import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';

void main() {
  runApp(const OmniPlayerTvApp());
}

class OmniPalette {
  static const Color bgDeepest = Color(0xFF0F0F10);
  static const Color bgPrimary = Color(0xFF141415);
  static const Color bgSurface = Color(0xFF19191B);
  static const Color bgRaised = Color(0xFF232325);
  static const Color border = Color(0x14EDEDED);
  static const Color borderStrong = Color(0x29EDEDED);
  static const Color textPrimary = Color(0xFFEDEDED);
  static const Color textSecondary = Color(0xFFA1A1A6);
  static const Color textMuted = Color(0xFF85858B);
  static const Color accent = Color(0xFFFF6B00);
  static const Color accentInk = Color(0xFF141415);
  static const Color positive = Color(0xFF4CC38A);
  static const Color negative = Color(0xFFE5484D);
}

class Channel {
  final String id;
  final String name;
  final String url;
  final String group;
  final String logo;
  final String country;

  const Channel({
    required this.id,
    required this.name,
    required this.url,
    required this.group,
    required this.logo,
    required this.country,
  });

  factory Channel.fromJson(Map<String, dynamic> json) {
    return Channel(
      id: (json['id'] ?? '').toString(),
      name: (json['name'] ?? 'Channel').toString(),
      url: (json['url'] ?? '').toString(),
      group: _stripEmoji((json['group'] ?? 'General').toString()),
      logo: (json['logo'] ?? '').toString(),
      country: _stripEmoji((json['country'] ?? 'India').toString()),
    );
  }
}

String _stripEmoji(String input) {
  final cleaned = input
      .replaceAll(
        RegExp(
          r'[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}]',
          unicode: true,
        ),
        '',
      )
      .trim();
  return cleaned.isEmpty ? input.trim() : cleaned;
}

class OmniPlayerTvApp extends StatelessWidget {
  const OmniPlayerTvApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OmniPlayer TV',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: OmniPalette.bgPrimary,
        colorScheme: const ColorScheme.dark(
          primary: OmniPalette.accent,
          onPrimary: OmniPalette.accentInk,
          surface: OmniPalette.bgSurface,
          onSurface: OmniPalette.textPrimary,
          error: OmniPalette.negative,
        ),
        useMaterial3: true,
      ),
      home: const OmniTvHome(),
    );
  }
}

class OmniTvHome extends StatefulWidget {
  const OmniTvHome({super.key});

  @override
  State<OmniTvHome> createState() => _OmniTvHomeState();
}

class _OmniTvHomeState extends State<OmniTvHome> {
  final List<Channel> _allChannels = [];
  final Set<String> _favorites = {};
  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _serverCtrl = TextEditingController(text: 'http://192.168.0.102:8765');

  bool _loadingChannels = true;
  bool _kidsMode = false;
  bool _theaterMode = false;
  bool _showSettings = false;
  String _selectedCategory = 'All';
  int _activeIndex = -1;

  VideoPlayerController? _videoCtrl;
  bool _videoInitializing = false;
  String? _videoError;
  bool _muted = false;

  @override
  void initState() {
    super.initState();
    _loadBundledChannels();
  }

  @override
  void dispose() {
    _videoCtrl?.dispose();
    _searchCtrl.dispose();
    _serverCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadBundledChannels() async {
    try {
      final raw = await rootBundle.loadString('assets/playlists.json');
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final list = (decoded['channels'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(Channel.fromJson)
          .where((c) => c.url.isNotEmpty)
          .toList();
      if (!mounted) return;
      setState(() {
        _allChannels
          ..clear()
          ..addAll(list);
        _loadingChannels = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingChannels = false);
    }
  }

  Future<void> _syncFromPcServer() async {
    final baseUrl = _serverCtrl.text.trim().replaceAll(RegExp(r'/+$'), '');
    if (baseUrl.isEmpty) return;
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.getUrl(Uri.parse('$baseUrl/api/channels'));
      final resp = await req.close();
      if (resp.statusCode != 200) {
        throw HttpException('HTTP ${resp.statusCode}');
      }
      final body = await resp.transform(utf8.decoder).join();
      final decoded = jsonDecode(body) as Map<String, dynamic>;
      final list = (decoded['channels'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(Channel.fromJson)
          .where((c) => c.url.isNotEmpty)
          .toList();
      if (!mounted) return;
      setState(() {
        _allChannels
          ..clear()
          ..addAll(list);
        _activeIndex = -1;
      });
      _showMessage('Synced ${list.length} channels from PC');
    } catch (e) {
      _showMessage('Sync failed: $e');
    } finally {
      client.close();
    }
  }

  void _showMessage(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(text, style: const TextStyle(color: OmniPalette.textPrimary)),
        backgroundColor: OmniPalette.bgRaised,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  List<String> get _categories {
    final groups = <String>{};
    for (final c in _filteredByKids) {
      groups.add(c.group);
    }
    return ['All', 'Favorites', ...groups];
  }

  List<Channel> get _filteredByKids {
    if (!_kidsMode) return _allChannels;
    return _allChannels.where((c) {
      final g = c.group.toLowerCase();
      return g.contains('kid') ||
          g.contains('cartoon') ||
          g.contains('nature') ||
          g.contains('animal') ||
          g.contains('space') ||
          g.contains('science');
    }).toList();
  }

  List<Channel> get _displayedChannels {
    final q = _searchCtrl.text.trim().toLowerCase();
    return _filteredByKids.where((c) {
      final matchCat = _selectedCategory == 'All' ||
          (_selectedCategory == 'Favorites'
              ? _favorites.contains(c.url)
              : c.group == _selectedCategory);
      final matchQuery = q.isEmpty ||
          c.name.toLowerCase().contains(q) ||
          c.group.toLowerCase().contains(q) ||
          c.country.toLowerCase().contains(q);
      return matchCat && matchQuery;
    }).toList();
  }

  Future<void> _playChannelAt(int index) async {
    final list = _displayedChannels;
    if (index < 0 || index >= list.length) return;
    final ch = list[index];

    setState(() {
      _activeIndex = index;
      _videoInitializing = true;
      _videoError = null;
    });

    final old = _videoCtrl;
    _videoCtrl = null;
    await old?.dispose();

    final ctrl = VideoPlayerController.networkUrl(Uri.parse(ch.url));
    try {
      await ctrl.initialize();
      await ctrl.setVolume(_muted ? 0.0 : 1.0);
      await ctrl.play();
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      setState(() {
        _videoCtrl = ctrl;
        _videoInitializing = false;
      });
    } catch (e) {
      await ctrl.dispose();
      if (!mounted) return;
      setState(() {
        _videoInitializing = false;
        _videoError = 'Stream unavailable (${ch.name})';
      });
    }
  }

  void _surfChannel(int delta) {
    final list = _displayedChannels;
    if (list.isEmpty) return;
    if (_activeIndex == -1) {
      _playChannelAt(0);
      return;
    }
    var next = (_activeIndex + delta) % list.length;
    if (next < 0) next += list.length;
    _playChannelAt(next);
  }

  void _playRandomChannel() {
    final list = _displayedChannels;
    if (list.isEmpty) return;
    _playChannelAt(Random().nextInt(list.length));
  }

  void _togglePlayPause() {
    final ctrl = _videoCtrl;
    if (ctrl == null || !ctrl.value.isInitialized) return;
    if (ctrl.value.isPlaying) {
      ctrl.pause();
    } else {
      ctrl.play();
    }
    setState(() {});
  }

  void _toggleMute() {
    setState(() => _muted = !_muted);
    _videoCtrl?.setVolume(_muted ? 0.0 : 1.0);
  }

  @override
  Widget build(BuildContext context) {
    final displayed = _displayedChannels;
    final activeChannel = (_activeIndex >= 0 && _activeIndex < displayed.length)
        ? displayed[_activeIndex]
        : null;
    final isWide = MediaQuery.of(context).size.width >= 900;

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.mediaPlayPause): _togglePlayPause,
        const SingleActivator(LogicalKeyboardKey.channelUp): () => _surfChannel(1),
        const SingleActivator(LogicalKeyboardKey.channelDown): () => _surfChannel(-1),
        const SingleActivator(LogicalKeyboardKey.pageUp): () => _surfChannel(1),
        const SingleActivator(LogicalKeyboardKey.pageDown): () => _surfChannel(-1),
        const SingleActivator(LogicalKeyboardKey.keyT): () =>
            setState(() => _theaterMode = !_theaterMode),
        const SingleActivator(LogicalKeyboardKey.keyM): _toggleMute,
        const SingleActivator(LogicalKeyboardKey.escape): () {
          if (_theaterMode) setState(() => _theaterMode = false);
          if (_showSettings) setState(() => _showSettings = false);
        },
      },
      child: Scaffold(
        body: SafeArea(
          child: Column(
            children: [
              _buildTopBar(),
              Expanded(
                child: _showSettings
                    ? _buildSettingsView()
                    : isWide
                        ? Row(
                            children: [
                              Expanded(flex: 13, child: _buildPlayerPane(activeChannel)),
                              if (!_theaterMode)
                                Expanded(flex: 10, child: _buildGuidePane(displayed)),
                            ],
                          )
                        : Column(
                            children: [
                              SizedBox(
                                height: _theaterMode
                                    ? MediaQuery.of(context).size.height - 80
                                    : 240,
                                child: _buildPlayerPane(activeChannel),
                              ),
                              if (!_theaterMode)
                                Expanded(child: _buildGuidePane(displayed)),
                            ],
                          ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTopBar() {
    return Container(
      height: 56,
      padding: const EdgeInsets.symmetric(horizontal: 20),
      decoration: const BoxDecoration(
        color: OmniPalette.bgDeepest,
        border: Border(bottom: BorderSide(color: OmniPalette.border)),
      ),
      child: Row(
        children: [
          const Icon(Icons.live_tv_outlined, color: OmniPalette.accent, size: 20),
          const SizedBox(width: 8),
          const Text(
            'OmniPlayer',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: OmniPalette.textPrimary,
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _TopNavButton(
                    label: 'TV Guide',
                    icon: Icons.grid_view_outlined,
                    active: !_showSettings && !_theaterMode,
                    onPressed: () => setState(() {
                      _showSettings = false;
                      _theaterMode = false;
                    }),
                  ),
                  const SizedBox(width: 8),
                  _TopNavButton(
                    label: 'Theater',
                    icon: Icons.aspect_ratio_outlined,
                    active: !_showSettings && _theaterMode,
                    onPressed: () => setState(() {
                      _showSettings = false;
                      _theaterMode = !_theaterMode;
                    }),
                  ),
                  const SizedBox(width: 8),
                  _TopNavButton(
                    label: 'Settings',
                    icon: Icons.settings_outlined,
                    active: _showSettings,
                    onPressed: () => setState(() => _showSettings = !_showSettings),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(width: 8),
          OutlinedButton.icon(
            onPressed: _playRandomChannel,
            style: OutlinedButton.styleFrom(
              foregroundColor: OmniPalette.textPrimary,
              backgroundColor: OmniPalette.bgRaised,
              side: const BorderSide(color: OmniPalette.border),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
              minimumSize: const Size(0, 36),
            ),
            icon: const Icon(Icons.shuffle, size: 16),
            label: const Text('Random'),
          ),
        ],
      ),
    );
  }

  Widget _buildPlayerPane(Channel? activeChannel) {
    final ctrl = _videoCtrl;
    final isPlaying = ctrl != null && ctrl.value.isInitialized && ctrl.value.isPlaying;

    return Container(
      color: Colors.black,
      child: Column(
        children: [
          Expanded(
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (ctrl != null && ctrl.value.isInitialized)
                  Center(
                    child: AspectRatio(
                      aspectRatio: ctrl.value.aspectRatio > 0
                          ? ctrl.value.aspectRatio
                          : 16 / 9,
                      child: VideoPlayer(ctrl),
                    ),
                  )
                else if (!_videoInitializing && _videoError == null)
                  Container(
                    color: OmniPalette.bgDeepest,
                    alignment: Alignment.center,
                    padding: const EdgeInsets.all(16),
                    child: SingleChildScrollView(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(Icons.tv, size: 32, color: OmniPalette.textMuted),
                          const SizedBox(height: 8),
                          const Text(
                            'Select a channel',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w500,
                              color: OmniPalette.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Choose a feed from the guide using your remote or touch',
                            style: TextStyle(fontSize: 13, color: OmniPalette.textSecondary),
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 12),
                          ElevatedButton.icon(
                            onPressed: _displayedChannels.isNotEmpty ? () => _playChannelAt(0) : null,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: OmniPalette.accent,
                              foregroundColor: OmniPalette.accentInk,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              minimumSize: const Size(0, 36),
                            ),
                            icon: const Icon(Icons.play_arrow, size: 18),
                            label: const Text('Start watching', style: TextStyle(fontWeight: FontWeight.w600)),
                          ),
                        ],
                      ),
                    ),
                  ),
                if (activeChannel != null)
                  Positioned(
                    top: 16,
                    left: 16,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(
                        color: const Color(0xEB141415),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: OmniPalette.borderStrong),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: const BoxDecoration(
                              color: OmniPalette.accent,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            activeChannel.name,
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w500,
                              color: OmniPalette.textPrimary,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            '${activeChannel.country} / ${activeChannel.group}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: OmniPalette.textSecondary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                if (_videoInitializing)
                  Container(
                    color: const Color(0xE60F0F10),
                    alignment: Alignment.center,
                    child: const CircularProgressIndicator(color: OmniPalette.accent),
                  ),
                if (_videoError != null)
                  Container(
                    color: OmniPalette.bgDeepest,
                    alignment: Alignment.center,
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.error_outline, size: 32, color: OmniPalette.negative),
                        const SizedBox(height: 12),
                        Text(
                          _videoError!,
                          style: const TextStyle(color: OmniPalette.textPrimary, fontSize: 15),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 16),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            ElevatedButton(
                              onPressed: () => _surfChannel(1),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: OmniPalette.accent,
                                foregroundColor: OmniPalette.accentInk,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              ),
                              child: const Text('Next channel'),
                            ),
                            const SizedBox(width: 8),
                            OutlinedButton(
                              onPressed: () => _playChannelAt(_activeIndex),
                              style: OutlinedButton.styleFrom(
                                foregroundColor: OmniPalette.textPrimary,
                                side: const BorderSide(color: OmniPalette.borderStrong),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                              ),
                              child: const Text('Retry'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
          Container(
            height: 52,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            decoration: const BoxDecoration(
              color: OmniPalette.bgDeepest,
              border: Border(top: BorderSide(color: OmniPalette.border)),
            ),
            child: Row(
              children: [
                IconButton(
                  onPressed: _togglePlayPause,
                  style: IconButton.styleFrom(
                    backgroundColor: OmniPalette.accent,
                    foregroundColor: OmniPalette.accentInk,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  ),
                  icon: Icon(isPlaying ? Icons.pause : Icons.play_arrow, size: 18),
                  tooltip: 'Play / Pause',
                ),
                const SizedBox(width: 8),
                IconButton(
                  onPressed: () => _surfChannel(-1),
                  icon: const Icon(Icons.skip_previous, size: 20),
                  color: OmniPalette.textSecondary,
                  tooltip: 'Previous channel',
                ),
                IconButton(
                  onPressed: () => _surfChannel(1),
                  icon: const Icon(Icons.skip_next, size: 20),
                  color: OmniPalette.textSecondary,
                  tooltip: 'Next channel',
                ),
                IconButton(
                  onPressed: _toggleMute,
                  icon: Icon(_muted ? Icons.volume_off : Icons.volume_up, size: 20),
                  color: OmniPalette.textSecondary,
                  tooltip: 'Mute',
                ),
                const Spacer(),
                IconButton(
                  onPressed: () => setState(() => _theaterMode = !_theaterMode),
                  icon: Icon(
                    _theaterMode ? Icons.fullscreen_exit : Icons.fullscreen,
                    size: 20,
                  ),
                  color: OmniPalette.textSecondary,
                  tooltip: 'Theater mode',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildGuidePane(List<Channel> displayed) {
    final categories = _categories;
    return Container(
      decoration: const BoxDecoration(
        color: OmniPalette.bgSurface,
        border: Border(left: BorderSide(color: OmniPalette.border)),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                TextField(
                  controller: _searchCtrl,
                  onChanged: (_) => setState(() {}),
                  style: const TextStyle(fontSize: 13, color: OmniPalette.textPrimary),
                  decoration: InputDecoration(
                    hintText: 'Search',
                    hintStyle: const TextStyle(color: OmniPalette.textMuted),
                    prefixIcon: const Icon(Icons.search, size: 18, color: OmniPalette.textMuted),
                    suffixIcon: _searchCtrl.text.isNotEmpty
                        ? IconButton(
                            icon: const Icon(Icons.close, size: 16, color: OmniPalette.textSecondary),
                            onPressed: () {
                              _searchCtrl.clear();
                              setState(() {});
                            },
                          )
                        : null,
                    filled: true,
                    fillColor: OmniPalette.bgDeepest,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: const BorderSide(color: OmniPalette.border),
                    ),
                    focusedBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(8),
                      borderSide: const BorderSide(color: OmniPalette.accent),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: 32,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: categories.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (context, idx) {
                      final cat = categories[idx];
                      final active = cat == _selectedCategory;
                      final count = cat == 'All'
                          ? _filteredByKids.length
                          : cat == 'Favorites'
                              ? _filteredByKids.where((c) => _favorites.contains(c.url)).length
                              : _filteredByKids.where((c) => c.group == cat).length;
                      return _TvFocusButton(
                        active: active,
                        onPressed: () => setState(() {
                          _selectedCategory = cat;
                          _activeIndex = -1;
                        }),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              cat,
                              style: TextStyle(
                                fontSize: 13,
                                fontWeight: active ? FontWeight.w500 : FontWeight.w400,
                                color: active ? OmniPalette.textPrimary : OmniPalette.textSecondary,
                              ),
                            ),
                            const SizedBox(width: 6),
                            Text(
                              '$count',
                              style: TextStyle(
                                fontSize: 11,
                                fontFamily: 'monospace',
                                color: active ? OmniPalette.accent : OmniPalette.textMuted,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
          const Divider(height: 1, color: OmniPalette.border),
          Expanded(
            child: _loadingChannels
                ? const Center(child: CircularProgressIndicator(color: OmniPalette.accent))
                : displayed.isEmpty
                    ? const Center(
                        child: Text(
                          'No channels found',
                          style: TextStyle(color: OmniPalette.textMuted),
                        ),
                      )
                    : GridView.builder(
                        padding: const EdgeInsets.all(16),
                        gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                          maxCrossAxisExtent: 220,
                          mainAxisSpacing: 12,
                          crossAxisSpacing: 12,
                          childAspectRatio: 1.28,
                        ),
                        itemCount: displayed.length,
                        itemBuilder: (context, idx) {
                          final ch = displayed[idx];
                          final isActive = idx == _activeIndex;
                          final isFav = _favorites.contains(ch.url);
                          return _ChannelCard(
                            channel: ch,
                            active: isActive,
                            favorite: isFav,
                            onTap: () => _playChannelAt(idx),
                            onToggleFav: () {
                              setState(() {
                                if (isFav) {
                                  _favorites.remove(ch.url);
                                } else {
                                  _favorites.add(ch.url);
                                }
                              });
                            },
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }

  Widget _buildSettingsView() {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Settings',
                style: TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w500,
                  color: OmniPalette.textPrimary,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                'PC server sync and kids filter',
                style: TextStyle(fontSize: 14, color: OmniPalette.textSecondary),
              ),
              const SizedBox(height: 24),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: OmniPalette.bgSurface,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: OmniPalette.border),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Sync channels from OmniPlayer PC',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w500,
                        color: OmniPalette.textPrimary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Enter the LAN URL shown in OmniPlayer Settings on your computer.',
                      style: TextStyle(fontSize: 13, color: OmniPalette.textSecondary),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _serverCtrl,
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 13,
                              color: OmniPalette.textPrimary,
                            ),
                            decoration: InputDecoration(
                              filled: true,
                              fillColor: OmniPalette.bgDeepest,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: const BorderSide(color: OmniPalette.border),
                              ),
                              focusedBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(8),
                                borderSide: const BorderSide(color: OmniPalette.accent),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        ElevatedButton(
                          onPressed: _syncFromPcServer,
                          style: ElevatedButton.styleFrom(
                            backgroundColor: OmniPalette.accent,
                            foregroundColor: OmniPalette.accentInk,
                            minimumSize: const Size(0, 40),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                          ),
                          child: const Text('Sync', style: TextStyle(fontWeight: FontWeight.w600)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Material(
                color: OmniPalette.bgSurface,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: const BorderSide(color: OmniPalette.border),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _kidsMode,
                    activeThumbColor: OmniPalette.accent,
                    title: const Text(
                      'Kids safe mode',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w500,
                        color: OmniPalette.textPrimary,
                      ),
                    ),
                    subtitle: const Text(
                      'Filter the guide to Cartoons, Kids, Nature, Animals, and Science feeds.',
                      style: TextStyle(fontSize: 13, color: OmniPalette.textSecondary),
                    ),
                    onChanged: (val) => setState(() {
                      _kidsMode = val;
                      _selectedCategory = 'All';
                      _activeIndex = -1;
                    }),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TopNavButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool active;
  final VoidCallback onPressed;

  const _TopNavButton({
    required this.label,
    required this.icon,
    required this.active,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    return TextButton.icon(
      onPressed: onPressed,
      style: TextButton.styleFrom(
        backgroundColor: active ? OmniPalette.bgRaised : Colors.transparent,
        foregroundColor: active ? OmniPalette.textPrimary : OmniPalette.textSecondary,
        side: BorderSide(color: active ? OmniPalette.borderStrong : Colors.transparent),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        minimumSize: const Size(0, 32),
        padding: const EdgeInsets.symmetric(horizontal: 12),
      ),
      icon: Icon(icon, size: 16, color: active ? OmniPalette.accent : OmniPalette.textSecondary),
      label: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500)),
    );
  }
}

class _TvFocusButton extends StatefulWidget {
  final bool active;
  final VoidCallback onPressed;
  final Widget child;

  const _TvFocusButton({
    required this.active,
    required this.onPressed,
    required this.child,
  });

  @override
  State<_TvFocusButton> createState() => _TvFocusButtonState();
}

class _TvFocusButtonState extends State<_TvFocusButton> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: widget.onPressed,
      onFocusChange: (f) => setState(() => _focused = f),
      borderRadius: BorderRadius.circular(8),
      child: Container(
        height: 32,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: (widget.active || _focused) ? OmniPalette.bgRaised : OmniPalette.bgPrimary,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: _focused
                ? OmniPalette.accent
                : widget.active
                    ? OmniPalette.accent
                    : OmniPalette.border,
            width: _focused ? 2 : 1,
          ),
        ),
        child: widget.child,
      ),
    );
  }
}

class _ChannelCard extends StatefulWidget {
  final Channel channel;
  final bool active;
  final bool favorite;
  final VoidCallback onTap;
  final VoidCallback onToggleFav;

  const _ChannelCard({
    required this.channel,
    required this.active,
    required this.favorite,
    required this.onTap,
    required this.onToggleFav,
  });

  @override
  State<_ChannelCard> createState() => _ChannelCardState();
}

class _ChannelCardState extends State<_ChannelCard> {
  bool _focused = false;

  @override
  Widget build(BuildContext context) {
    final initials = widget.channel.name.length >= 2
        ? widget.channel.name.substring(0, 2).toUpperCase()
        : 'TV';

    return InkWell(
      onTap: widget.onTap,
      onFocusChange: (f) => setState(() => _focused = f),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(8),
        decoration: BoxDecoration(
          color: (widget.active || _focused) ? OmniPalette.bgRaised : OmniPalette.bgPrimary,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: (_focused || widget.active) ? OmniPalette.accent : OmniPalette.border,
            width: _focused ? 2 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Stack(
                children: [
                  Container(
                    width: double.infinity,
                    decoration: BoxDecoration(
                      color: OmniPalette.bgDeepest,
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: OmniPalette.border),
                    ),
                    alignment: Alignment.center,
                    child: widget.channel.logo.startsWith('http')
                        ? Image.network(
                            widget.channel.logo,
                            fit: BoxFit.contain,
                            width: 64,
                            height: 48,
                            errorBuilder: (_, _, _) => Text(
                              initials,
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                color: OmniPalette.textMuted,
                                fontSize: 16,
                              ),
                            ),
                          )
                        : Text(
                            initials,
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              color: OmniPalette.textMuted,
                              fontSize: 16,
                            ),
                          ),
                  ),
                  Positioned(
                    top: 4,
                    right: 4,
                    child: IconButton(
                      onPressed: widget.onToggleFav,
                      padding: EdgeInsets.zero,
                      constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                      icon: Icon(
                        widget.favorite ? Icons.star : Icons.star_border,
                        size: 16,
                        color: widget.favorite ? OmniPalette.accent : OmniPalette.textMuted,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Text(
              widget.channel.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w500,
                color: OmniPalette.textPrimary,
              ),
            ),
            const SizedBox(height: 2),
            Row(
              children: [
                Text(
                  widget.channel.country,
                  style: const TextStyle(fontSize: 11, color: OmniPalette.textMuted),
                ),
                const Spacer(),
                Flexible(
                  child: Text(
                    widget.channel.group,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 11, color: OmniPalette.textMuted),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
