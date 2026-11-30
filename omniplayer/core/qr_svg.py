"""Minimal, zero-dependency QR Code (Model 2, Byte mode, EC Level L) SVG generator."""

from typing import List, Tuple

# (version, size, total_data_codewords, ec_codewords, alignment_centers)
_VERSIONS = [
    (1, 21, 19, 7, []),
    (2, 25, 34, 10, [6, 18]),
    (3, 29, 55, 15, [6, 22]),
    (4, 33, 80, 20, [6, 26]),
]

# Precompute GF(256) exp/log tables with primitive polynomial 0x11d
_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_gen_poly(degree: int) -> List[int]:
    poly = [1]
    for i in range(degree):
        nxt = [0] * (len(poly) + 1)
        factor = _GF_EXP[i]
        for j, coef in enumerate(poly):
            nxt[j] ^= coef
            nxt[j + 1] ^= _gf_mul(coef, factor)
        poly = nxt
    return poly


def _rs_encode(data: List[int], ec_count: int) -> List[int]:
    gen = _rs_gen_poly(ec_count)
    res = list(data) + [0] * ec_count
    for i in range(len(data)):
        coef = res[i]
        if coef != 0:
            for j in range(len(gen)):
                res[i + j] ^= _gf_mul(gen[j], coef)
    return res[len(data):]


def _encode_data(payload: bytes, total_data_cw: int) -> List[int]:
    bits: List[int] = []

    def push(val: int, length: int) -> None:
        for shift in range(length - 1, -1, -1):
            bits.append((val >> shift) & 1)

    push(0b0100, 4)  # Byte mode
    push(len(payload), 8)
    for b in payload:
        push(b, 8)

    max_bits = total_data_cw * 8
    push(0, min(4, max_bits - len(bits)))
    while len(bits) % 8 != 0:
        bits.append(0)

    codewords = [
        int("".join(str(b) for b in bits[i : i + 8]), 2)
        for i in range(0, len(bits), 8)
    ]
    pad_bytes = (0xEC, 0x11)
    idx = 0
    while len(codewords) < total_data_cw:
        codewords.append(pad_bytes[idx % 2])
        idx += 1
    return codewords


def _format_bits(mask: int) -> int:
    # EC Level L = 01
    data = (0b01 << 3) | mask
    rem = data << 10
    gen = 0b10100110111
    for i in range(4, -1, -1):
        if (rem >> (i + 10)) & 1:
            rem ^= gen << i
    return ((data << 10) | rem) ^ 0b101010000010010


def _build_base_matrix(size: int, align_centers: List[int]) -> Tuple[List[List[int]], List[List[bool]]]:
    mat = [[0] * size for _ in range(size)]
    reserved = [[False] * size for _ in range(size)]

    def set_mod(r: int, c: int, val: int) -> None:
        if 0 <= r < size and 0 <= c < size:
            mat[r][c] = val
            reserved[r][c] = True

    def place_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if not (0 <= r < size and 0 <= c < size):
                    continue
                if dr in (-1, 7) or dc in (-1, 7):
                    set_mod(r, c, 0)
                elif dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4):
                    set_mod(r, c, 1)
                else:
                    set_mod(r, c, 0)

    place_finder(0, 0)
    place_finder(0, size - 7)
    place_finder(size - 7, 0)

    # Alignment patterns
    for r0 in align_centers:
        for c0 in align_centers:
            if (r0 == 6 and c0 == 6) or (r0 == 6 and c0 == size - 7) or (r0 == size - 7 and c0 == 6):
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    val = 1 if (abs(dr) == 2 or abs(dc) == 2 or (dr == 0 and dc == 0)) else 0
                    set_mod(r0 + dr, c0 + dc, val)

    # Timing patterns
    for i in range(8, size - 8):
        val = 1 if i % 2 == 0 else 0
        if not reserved[6][i]:
            set_mod(6, i, val)
        if not reserved[i][6]:
            set_mod(i, 6, val)

    # Dark module
    set_mod(size - 8, 8, 1)

    # Reserve format info areas
    for i in range(9):
        if i != 6:
            reserved[8][i] = True
            reserved[i][8] = True
    for i in range(8):
        reserved[8][size - 1 - i] = True
        reserved[size - 1 - i][8] = True

    return mat, reserved


def _apply_format(mat: List[List[int]], size: int, mask: int) -> None:
    fmt = _format_bits(mask)
    for i in range(6):
        bit = (fmt >> i) & 1
        mat[8][size - 1 - i] = bit
        mat[i][8] = bit
    mat[7][8] = (fmt >> 6) & 1
    mat[8][size - 7] = (fmt >> 6) & 1
    mat[8][8] = (fmt >> 7) & 1
    mat[8][size - 8] = (fmt >> 7) & 1
    mat[8][7] = (fmt >> 8) & 1
    mat[size - 7][8] = (fmt >> 8) & 1
    for i in range(9, 15):
        bit = (fmt >> i) & 1
        mat[8][14 - i] = bit
        mat[size - 15 + i][8] = bit


def _mask_cond(mask: int, r: int, c: int) -> bool:
    if mask == 0:
        return (r + c) % 2 == 0
    if mask == 1:
        return r % 2 == 0
    if mask == 2:
        return c % 3 == 0
    if mask == 3:
        return (r + c) % 3 == 0
    if mask == 4:
        return ((r // 2) + (c // 3)) % 2 == 0
    if mask == 5:
        return ((r * c) % 2) + ((r * c) % 3) == 0
    if mask == 6:
        return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
    return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0


def _penalty(mat: List[List[int]], size: int) -> int:
    score = 0
    for r in range(size):
        run = 1
        for c in range(1, size):
            if mat[r][c] == mat[r][c - 1]:
                run += 1
            else:
                if run >= 5:
                    score += 3 + (run - 5)
                run = 1
        if run >= 5:
            score += 3 + (run - 5)
    for c in range(size):
        run = 1
        for r in range(1, size):
            if mat[r][c] == mat[r - 1][c]:
                run += 1
            else:
                if run >= 5:
                    score += 3 + (run - 5)
                run = 1
        if run >= 5:
            score += 3 + (run - 5)
    for r in range(size - 1):
        for c in range(size - 1):
            v = mat[r][c]
            if v == mat[r][c + 1] == mat[r + 1][c] == mat[r + 1][c + 1]:
                score += 3
    return score


def generate_qr_matrix(text: str) -> List[List[int]]:
    payload = text.encode("utf-8")
    chosen = None
    for ver, size, data_cw, ec_cw, align in _VERSIONS:
        # 4-bit mode + 8-bit length = 12 bits -> max byte capacity
        if len(payload) <= data_cw - 2:
            chosen = (ver, size, data_cw, ec_cw, align)
            break
    if chosen is None:
        raise ValueError("Text too long for QR Version 1-4")

    _, size, data_cw, ec_cw, align = chosen
    data = _encode_data(payload, data_cw)
    ec = _rs_encode(data, ec_cw)
    all_bits = []
    for byte in data + ec:
        for shift in range(7, -1, -1):
            all_bits.append((byte >> shift) & 1)

    base, reserved = _build_base_matrix(size, align)

    # Place data bits
    bit_idx = 0
    col = size - 1
    upward = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if upward else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not reserved[r][c]:
                    base[r][c] = all_bits[bit_idx] if bit_idx < len(all_bits) else 0
                    bit_idx += 1
        upward = not upward
        col -= 2

    best_mat = None
    best_score = None
    for mask in range(8):
        cand = [row[:] for row in base]
        for r in range(size):
            for c in range(size):
                if not reserved[r][c] and _mask_cond(mask, r, c):
                    cand[r][c] ^= 1
        _apply_format(cand, size, mask)
        sc = _penalty(cand, size)
        if best_score is None or sc < best_score:
            best_score = sc
            best_mat = cand

    return best_mat


def generate_qr_svg(text: str, quiet_zone: int = 3) -> str:
    mat = generate_qr_matrix(text)
    size = len(mat)
    total = size + quiet_zone * 2
    rects = []
    for r in range(size):
        for c in range(size):
            if mat[r][c]:
                rects.append(f'<rect x="{c + quiet_zone}" y="{r + quiet_zone}" width="1" height="1"/>')
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {total}" '
        f'shape-rendering="crispEdges">'
        f'<rect width="{total}" height="{total}" fill="#ffffff"/>'
        f'<g fill="#07090e">{"".join(rects)}</g>'
        f'</svg>'
    )
