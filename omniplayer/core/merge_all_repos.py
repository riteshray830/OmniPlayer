import re
import json
import os

def clean_channel_name(name):
    # Remove resolution tags and geo tags
    name = re.sub(r'\s*\(\d+p\)', '', name)
    name = re.sub(r'\s*\[Geo-blocked\]', '', name)
    name = re.sub(r'\s*HD$', '', name)
    name = re.sub(r'\s*\(FHD\)', '', name)
    name = re.sub(r'\s*\(4K\)', '', name)
    return name.strip()

core_dir = "c:/Users/rites/Downloads/chat/omniplayer/core"
files = [
    ("india.m3u", "🇮🇳 India"),
    ("hindi.m3u", "🇮🇳 India"),
    ("freetv.m3u", "🌍 Global")
]

raw_channels = []

for filename, default_country in files:
    filepath = os.path.join(core_dir, filename)
    if not os.path.isfile(filepath):
        continue
    with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
        lines = f.readlines()
    
    current = None
    for l in lines:
        l = l.strip()
        if l.startswith("#EXTINF:"):
            logo_m = re.search(r'tvg-logo=["\']([^"\']+)["\']', l)
            group_m = re.search(r'group-title=["\']([^"\']+)["\']', l)
            name = l.split(",")[-1].strip()
            current = {
                "name": clean_channel_name(name),
                "logo": logo_m.group(1) if logo_m else "",
                "raw_group": group_m.group(1) if group_m else "",
                "country": default_country,
                "url": ""
            }
        elif current and (l.startswith("http://") or l.startswith("https://")):
            current["url"] = l
            if "[Geo-blocked]" not in l and "[Geo-blocked]" not in current["name"]:
                raw_channels.append(current)
            current = None

print(f"Total raw channels extracted from repos: {len(raw_channels)}")

def assign_country(ch):
    name = ch["name"].lower()
    raw = ch.get("raw_group", "").lower()
    c = ch.get("country", "")

    if "india" in c or "india" in raw or any(k in name for k in [
        "aaj tak", "ndtv", "zee", "abp", "republic", "dd ", "9x", "mastiii", "b4u", "colors", 
        "goldmines", "dangal", "times now", "wion", "telugu", "tamil", "bengali", "marathi", 
        "gujarati", "punjabi", "malayalam", "kannada", "sansad", "cnbc", "india tv", "bhojpuri",
        "shemaroo", "manoranjan", "bharat", "samachar", "khabar", "sharma", "hungama", "pogo"
    ]):
        return "🇮🇳 India"
    if "usa" in raw or "united states" in raw or any(k in name for k in ["nasa", "stadium", "retro cinema", "rakuten", "pbs", "cbs", "nbc", "abc"]):
        return "🇺🇸 USA"
    if "uk" in raw or "united kingdom" in raw or any(k in name for k in ["bbc", "itv", "sky news", "channel 4"]):
        return "🇬🇧 UK"
    if "red bull" in name:
        return "🇦🇹 Austria"
    if "euronews" in name:
        return "🇪🇺 Europe"
    if "france" in raw or "france 24" in name:
        return "🇫🇷 France"
    if "germany" in raw or "dw " in name:
        return "🇩🇪 Germany"
    if "al jazeera" in name:
        return "🇶🇦 Qatar"
    if "anime" in name:
        return "🇯🇵 Japan"
    return "🌍 Global"

def classify_channel(ch):
    name = ch["name"].lower()
    raw = ch.get("raw_group", "").lower()

    # 1. Kids & Cartoons
    if any(k in name for k in ["cartoon", "kids", "pogo", "hungama", "disney", "nick", "toons", "rhymes", "ducktv", "anime", "baby", "toonz", "chotoonz", "sonic", "junior"]):
        return "🧸 Kids & Cartoons"

    # 2. Movies & TV Shows (Super Shows, Cinema, Series)
    if any(m in name for m in [
        "colors", "goldmines", "cinema", "movie", "cineplex", "&tv", "&picture", "dangal", "b4u movie", 
        "b4u kadak", "b4u bhojpuri", "bhojpuri cinema", "manoranjan", "bollywood", "box cinema", "film", 
        "shemaroo", "asianet movie", "etv cinema", "maha movie", "movie plus", "cine", "film", "series",
        "drama", "serial", "rakuten", "retro cinema", "hollywood"
    ]) or any(m in raw for m in ["movie", "entertainment", "cinema", "series"]):
        return "🎬 Movies & TV Shows"

    # 3. Music & Hits
    if any(m in name for m in ["9xm", "9x", "music", "mastiii", "b4u music", "beats", "tashan", "jalwa", "jhakaas", "7s", "7x", "clubbing", "pop hits", "dance", "mtv", "bhojpuriya"]) or "music" in raw:
        return "🎵 Music & Hits"

    # 4. Sports & Live Events
    if any(s in name for s in ["sports", "cricket", "dd sports", "red bull", "stadium", "football", "racing", "extreme", "fight"]) or "sport" in raw:
        return "⚽ Sports & Action"

    # 5. Animals & Nature
    if any(a in name for a in ["wild", "safari", "aquarium", "nature", "animal", "pet", "ocean", "zoo", "earth"]):
        return "🦁 Animals & Nature"

    # 6. Science & Tech / Space
    if any(sc in name for sc in ["nasa", "space", "iss", "tech", "science", "discovery", "astronomy"]):
        return "🚀 Science & Space"

    # 7. Indian Regional
    if any(r in name for r in ["telugu", "tamil", "bengali", "marathi", "gujarati", "punjabi", "kannada", "malayalam", "majha", "ananda", "asmita", "kairali", "asianet", "tv9", "10 tv", "ptc", "bhojpuri", "odia", "assam", "surya", "gemini", "etv"]):
        return "🇮🇳 Indian Regional"

    # 8. Indian News
    if any(n in name for n in ["aaj tak", "ndtv", "india today", "abp", "republic", "zee news", "news18", "wion", "times now", "dd news", "cnbc", "sansad", "india tv", "news nation", "bharat", "samachar", "live", "khabar", "24", "dainik", "lokmat", "pratham"]):
        return "🇮🇳 Indian News"

    # 9. World News
    if any(wn in name for wn in ["euronews", "al jazeera", "france 24", "bloomberg", "dw ", "sky news", "cnn", "bbc", "reuters", "cna", "nhk"]):
        return "📰 World News"

    if ch["country"] == "🇮🇳 India":
        return "🇮🇳 Indian Entertainment"

    return "🎭 General Entertainment"

# Deduplicate by stream URL and clean name
seen_urls = set()
seen_names = set()
curated_all = []

# Priority Indian channels to guarantee they appear first
priority_keywords = [
    "Colors", "Colors Cineplex", "Colors Cineplex Bollywood", "Colors Cineplex Superhits", "Colors Rishtey",
    "&pictures", "&TV", "Goldmines", "Goldmines Action", "Goldmines Bollywood", "Goldmines 2",
    "Dangal TV", "Dangal 2", "B4U Movies", "B4U Kadak", "B4U Bhojpuri", "Bhojpuri Cinema",
    "Cinema TV", "Box Cinema", "Bollywood Masala", "Asianet Movies", "Shemaroo TV", "ETV Cinema",
    "Aaj Tak", "NDTV India", "NDTV 24x7", "India Today", "ABP News", "Republic Bharat", "Republic TV",
    "Zee News", "Zee Business", "News18 India", "WION", "Times Now", "Times Now Navbharat",
    "DD News", "DD National", "DD Sports", "CNBC Awaaz", "CNBC TV18", "Sansad TV", "India TV",
    "9XM", "9X Jalwa", "9X Tashan", "9X Jhakaas", "Mastiii", "B4U Music", "7X Music", "MTV Beats",
    "ABP Majha", "ABP Ananda", "ABP Asmita", "TV9 Telugu", "10 TV", "PTC Punjabi", "Asianet News",
    "Classic Toons 24/7 (Bugs Bunny & Popeye)", "Duck TV Kids (Toddler & Baby)", "Anime Hits & Action Toons",
    "90s Retro Kids Cartoons", "Lego Animation Stories", "Nursery Rhymes & Kids Songs",
    "Red Bull TV (Extreme Sports)", "Stadium Sports Live", "WildEarth African Safari Live", "Ocean Coral Reef & Aquarium",
    "Puppies & Kittens TV Live", "NASA TV (Public HD)", "ISS Live Earth Space Station",
    "Euronews (English)", "Al Jazeera English News", "France 24 English", "Bloomberg TV Live", "DW News"
]

# Pass 1: Add priority channels
for ch in raw_channels:
    nl = ch["name"].lower()
    for kw in priority_keywords:
        if kw.lower() in nl:
            url = ch["url"]
            name = ch["name"]
            if url not in seen_urls and name not in seen_names:
                ch["country"] = assign_country(ch)
                ch["group"] = classify_channel(ch)
                ch["id"] = f"ch_{len(curated_all)+1}"
                curated_all.append(ch)
                seen_urls.add(url)
                seen_names.add(name)
            break

# Pass 2: Add all other valid channels (giving preference to channels with logos)
for ch in raw_channels:
    url = ch["url"]
    name = ch["name"]
    if url not in seen_urls and name not in seen_names and len(name) > 2 and len(name) < 40:
        ch["country"] = assign_country(ch)
        ch["group"] = classify_channel(ch)
        ch["id"] = f"ch_{len(curated_all)+1}"
        curated_all.append(ch)
        seen_urls.add(url)
        seen_names.add(name)

print(f"Total curated and deduplicated channels: {len(curated_all)}")

# Save to playlists.json
output_path = os.path.join(core_dir, "playlists.json")
with open(output_path, "w", encoding="utf-8") as f:
    json.dump({"channels": curated_all}, f, indent=2)

# Copy to flutter assets
flutter_asset = "c:/Users/rites/Downloads/chat/omniplayer_tv/assets/playlists.json"
with open(flutter_asset, "w", encoding="utf-8") as f:
    json.dump({"channels": curated_all}, f, indent=2)

print("Saved to both OmniPlayer Web and Android TV assets!")
