import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:video_player/video_player.dart';

void main() {
  runApp(const OmniPlayerMobileApp());
}

class OmniColors {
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

class OmniPlayerMobileApp extends StatelessWidget {
  const OmniPlayerMobileApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'OmniPlayer',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: OmniColors.bgPrimary,
        colorScheme: const ColorScheme.dark(
          primary: OmniColors.accent,
          onPrimary: OmniColors.accentInk,
          surface: OmniColors.bgSurface,
          onSurface: OmniColors.textPrimary,
          error: OmniColors.negative,
        ),
        useMaterial3: true,
      ),
      home: const OmniMobileHome(),
    );
  }
}

class OmniMobileHome extends StatefulWidget {
  const OmniMobileHome({super.key});

  @override
  State<OmniMobileHome> createState() => _OmniMobileHomeState();
}

class _OmniMobileHomeState extends State<OmniMobileHome> {
  final List<Channel> _allChannels = [];
  final Set<String> _favorites = {};
  final List<String> _recentFiles = [];

  final TextEditingController _searchCtrl = TextEditingController();
  final TextEditingController _streamUrlCtrl = TextEditingController();
  final TextEditingController _m3uUrlCtrl = TextEditingController();
  final TextEditingController _serverCtrl =
      TextEditingController(text: 'http://192.168.0.103:8765');

  int _tabIndex = 0;
  bool _loadingChannels = true;
  bool _kidsMode = false;
  bool _fullscreen = false;
  String _selectedCategory = 'All';
  int _activeIndex = -1;

  VideoPlayerController? _videoCtrl;
  Timer? _loadWatchdog;
  bool _videoInitializing = false;
  String? _videoError;
  bool _isLiveStream = true;
  String _nowPlayingTitle = '';
  String _nowPlayingSub = '';
  bool _muted = false;

  @override
  void initState() {
    super.initState();
    _initStateAsync();
  }

  Future<void> _initStateAsync() async {
    await _loadPrefs();
    await _loadBundledChannels();
  }

  @override
  void dispose() {
    _loadWatchdog?.cancel();
    _videoCtrl?.dispose();
    _searchCtrl.dispose();
    _streamUrlCtrl.dispose();
    _m3uUrlCtrl.dispose();
    _serverCtrl.dispose();
    if (_fullscreen) {
      SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
      SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    }
    super.dispose();
  }

  Future<void> _loadPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final favs = prefs.getStringList('favorites') ?? [];
      final recents = prefs.getStringList('recent_files') ?? [];
      final kids = prefs.getBool('kids_mode') ?? false;
      final server = prefs.getString('pc_server') ?? 'http://192.168.0.103:8765';
      if (!mounted) return;
      setState(() {
        _favorites.addAll(favs);
        _recentFiles.addAll(recents);
        _kidsMode = kids;
        _serverCtrl.text = server;
      });
    } catch (_) {}
  }

  Future<void> _saveFavorites() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList('favorites', _favorites.toList());
    } catch (_) {}
  }

  Future<void> _saveRecentFiles() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setStringList('recent_files', _recentFiles);
    } catch (_) {}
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

  List<String> get _categories {
    final groups = <String>{};
    for (final c in _filteredByKids) {
      groups.add(c.group);
    }
    return ['All', 'Favorites', ...groups];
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

  Future<void> _startVideo({
    required VideoPlayerController ctrl,
    required String title,
    required String subtitle,
    required bool isLive,
  }) async {
    _loadWatchdog?.cancel();
    setState(() {
      _videoInitializing = true;
      _videoError = null;
      _isLiveStream = isLive;
      _nowPlayingTitle = title;
      _nowPlayingSub = subtitle;
    });

    final old = _videoCtrl;
    _videoCtrl = null;
    await old?.dispose();

    if (isLive) {
      _loadWatchdog = Timer(const Duration(seconds: 14), () {
        if (!mounted || !_videoInitializing) return;
        setState(() {
          _videoInitializing = false;
          _videoError = 'Stream timed out ($title)';
        });
      });
    }

    try {
      await ctrl.initialize();
      await ctrl.setVolume(_muted ? 0.0 : 1.0);
      await ctrl.play();
      _loadWatchdog?.cancel();
      if (!mounted) {
        await ctrl.dispose();
        return;
      }
      ctrl.addListener(_onVideoTick);
      setState(() {
        _videoCtrl = ctrl;
        _videoInitializing = false;
      });
    } catch (_) {
      _loadWatchdog?.cancel();
      await ctrl.dispose();
      if (!mounted) return;
      setState(() {
        _videoInitializing = false;
        _videoError = 'Unable to play ($title)';
      });
    }
  }

  void _onVideoTick() {
    if (mounted) setState(() {});
  }

  Future<void> _playChannelAt(int index) async {
    final list = _displayedChannels;
    if (index < 0 || index >= list.length) return;
    final ch = list[index];
    setState(() => _activeIndex = index);
    await _startVideo(
      ctrl: VideoPlayerController.networkUrl(Uri.parse(ch.url)),
      title: ch.name,
      subtitle: '${ch.country} / ${ch.group}',
      isLive: true,
    );
  }

  Future<void> _playLocalFile(String path) async {
    final name = path.split(Platform.pathSeparator).last;
    setState(() {
      _activeIndex = -1;
      _recentFiles.remove(path);
      _recentFiles.insert(0, path);
      if (_recentFiles.length > 10) _recentFiles.removeLast();
    });
    _saveRecentFiles();
    await _startVideo(
      ctrl: VideoPlayerController.file(File(path)),
      title: name,
      subtitle: 'Local video',
      isLive: false,
    );
  }

  Future<void> _pickLocalVideo() async {
    try {
      final result = await FilePicker.pickFiles(type: FileType.video);
      final path = result.isNotEmpty ? result.first.path : null;
      if (path != null && path.isNotEmpty) {
        await _playLocalFile(path);
      }
    } catch (e) {
      _showToast('File picker error: $e');
    }
  }

  Future<void> _playCustomUrl() async {
    final url = _streamUrlCtrl.text.trim();
    if (url.isEmpty) return;
    setState(() => _activeIndex = -1);
    final isLive = url.toLowerCase().contains('.m3u8');
    await _startVideo(
      ctrl: VideoPlayerController.networkUrl(Uri.parse(url)),
      title: Uri.tryParse(url)?.host ?? 'Custom stream',
      subtitle: isLive ? 'Live stream' : 'Network video',
      isLive: isLive,
    );
  }

  Future<void> _importM3uFromUrl() async {
    final url = _m3uUrlCtrl.text.trim();
    if (url.isEmpty) return;
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      final req = await client.getUrl(Uri.parse(url));
      final resp = await req.close();
      if (resp.statusCode != 200) throw HttpException('HTTP ${resp.statusCode}');
      final content = await resp.transform(utf8.decoder).join();
      final parsed = _parseM3u(content);
      if (parsed.isEmpty) {
        _showToast('No channels found in playlist');
        return;
      }
      final existing = _allChannels.map((c) => c.url).toSet();
      var added = 0;
      for (final ch in parsed) {
        if (!existing.contains(ch.url)) {
          _allChannels.add(ch);
          existing.add(ch.url);
          added++;
        }
      }
      if (!mounted) return;
      setState(() {});
      _m3uUrlCtrl.clear();
      _showToast('Imported $added channels');
    } catch (e) {
      _showToast('Import failed: $e');
    } finally {
      client.close();
    }
  }

  List<Channel> _parseM3u(String content) {
    final result = <Channel>[];
    final lines = content.split(RegExp(r'\r?\n')).map((l) => l.trim()).where((l) => l.isNotEmpty);
    String? pendingName;
    String pendingGroup = 'Imported';
    String pendingLogo = '';

    for (final line in lines) {
      if (line.startsWith('#EXTINF:')) {
        final logoMatch = RegExp(r'tvg-logo=["\x27]([^"\x27]+)["\x27]', caseSensitive: false).firstMatch(line);
        final groupMatch = RegExp(r'group-title=["\x27]([^"\x27]+)["\x27]', caseSensitive: false).firstMatch(line);
        pendingLogo = logoMatch?.group(1) ?? '';
        pendingGroup = _stripEmoji(groupMatch?.group(1) ?? 'Imported');
        final commaIdx = line.indexOf(',');
        pendingName = commaIdx != -1 ? line.substring(commaIdx + 1).trim() : 'Channel';
      } else if (!line.startsWith('#') && pendingName != null) {
        if (line.startsWith('http://') || line.startsWith('https://')) {
          result.add(Channel(
            id: 'm3u_${result.length + 1}',
            name: pendingName,
            url: line,
            group: pendingGroup,
            logo: pendingLogo,
            country: 'Stream',
          ));
        }
        pendingName = null;
      }
    }
    return result;
  }

  Future<void> _syncFromPcServer() async {
    final baseUrl = _serverCtrl.text.trim().replaceAll(RegExp(r'/+$'), '');
    if (baseUrl.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('pc_server', baseUrl);

    final client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.getUrl(Uri.parse('$baseUrl/api/channels'));
      final resp = await req.close();
      if (resp.statusCode != 200) throw HttpException('HTTP ${resp.statusCode}');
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
      _showToast('Synced ${list.length} channels from PC');
    } catch (e) {
      _showToast('Sync failed: $e');
    } finally {
      client.close();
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

  void _playRandom() {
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

  Future<void> _toggleFullscreen() async {
    final next = !_fullscreen;
    setState(() => _fullscreen = next);
    if (next) {
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
      await SystemChrome.setPreferredOrientations([
        DeviceOrientation.landscapeLeft,
        DeviceOrientation.landscapeRight,
      ]);
    } else {
      await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
      await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
    }
  }

  void _showToast(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg, style: const TextStyle(color: OmniColors.textPrimary)),
        backgroundColor: OmniColors.bgRaised,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  String _formatDuration(Duration d) {
    final min = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final sec = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return d.inHours > 0 ? '${d.inHours}:$min:$sec' : '$min:$sec';
  }

  @override
  Widget build(BuildContext context) {
    if (_fullscreen) {
      return Scaffold(
        backgroundColor: Colors.black,
        body: SafeArea(child: _buildPlayerSection(expanded: true)),
      );
    }

    return Scaffold(
      appBar: AppBar(
        backgroundColor: OmniColors.bgDeepest,
        elevation: 0,
        titleSpacing: 16,
        title: const Row(
          children: [
            Icon(Icons.live_tv_outlined, color: OmniColors.accent, size: 20),
            SizedBox(width: 8),
            Text(
              'OmniPlayer',
              style: TextStyle(
                fontSize: 17,
                fontWeight: FontWeight.w600,
                color: OmniColors.textPrimary,
              ),
            ),
          ],
        ),
        actions: [
          if (_tabIndex == 0)
            TextButton.icon(
              onPressed: _playRandom,
              style: TextButton.styleFrom(foregroundColor: OmniColors.textPrimary),
              icon: const Icon(Icons.shuffle, size: 16, color: OmniColors.accent),
              label: const Text('Random'),
            ),
        ],
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: OmniColors.border),
        ),
      ),
      body: Column(
        children: [
          _buildPlayerSection(expanded: false),
          Expanded(
            child: IndexedStack(
              index: _tabIndex,
              children: [
                _buildLiveTvTab(),
                _buildLocalTab(),
                _buildSettingsTab(),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        backgroundColor: OmniColors.bgDeepest,
        indicatorColor: OmniColors.bgRaised,
        selectedIndex: _tabIndex,
        onDestinationSelected: (idx) => setState(() => _tabIndex = idx),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.tv_outlined),
            selectedIcon: Icon(Icons.tv, color: OmniColors.accent),
            label: 'Live TV',
          ),
          NavigationDestination(
            icon: Icon(Icons.folder_outlined),
            selectedIcon: Icon(Icons.folder, color: OmniColors.accent),
            label: 'Local',
          ),
          NavigationDestination(
            icon: Icon(Icons.settings_outlined),
            selectedIcon: Icon(Icons.settings, color: OmniColors.accent),
            label: 'Settings',
          ),
        ],
      ),
    );
  }

  Widget _buildPlayerSection({required bool expanded}) {
    final ctrl = _videoCtrl;
    final initialized = ctrl != null && ctrl.value.isInitialized;
    final isPlaying = initialized && ctrl.value.isPlaying;
    final pos = initialized ? ctrl.value.position : Duration.zero;
    final dur = initialized ? ctrl.value.duration : Duration.zero;

    final videoBox = Stack(
      fit: StackFit.expand,
      children: [
        if (initialized)
          Center(
            child: AspectRatio(
              aspectRatio: ctrl.value.aspectRatio > 0 ? ctrl.value.aspectRatio : 16 / 9,
              child: VideoPlayer(ctrl),
            ),
          )
        else if (!_videoInitializing && _videoError == null)
          Container(
            color: OmniColors.bgDeepest,
            alignment: Alignment.center,
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.play_circle_outline, size: 32, color: OmniColors.textMuted),
                const SizedBox(height: 8),
                const Text(
                  'Select a channel or local video',
                  style: TextStyle(fontSize: 14, color: OmniColors.textSecondary),
                ),
              ],
            ),
          ),
        if (_nowPlayingTitle.isNotEmpty)
          Positioned(
            top: 10,
            left: 10,
            right: 10,
            child: Align(
              alignment: Alignment.topLeft,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: const Color(0xD9141415),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: OmniColors.borderStrong),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 6,
                      height: 6,
                      decoration: BoxDecoration(
                        color: _isLiveStream ? OmniColors.accent : OmniColors.positive,
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        _nowPlayingTitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w500,
                          color: OmniColors.textPrimary,
                        ),
                      ),
                    ),
                    if (_nowPlayingSub.isNotEmpty) ...[
                      const SizedBox(width: 6),
                      Text(
                        _nowPlayingSub,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, color: OmniColors.textMuted),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        if (_videoInitializing)
          Container(
            color: const Color(0xE00F0F10),
            alignment: Alignment.center,
            child: const CircularProgressIndicator(color: OmniColors.accent),
          ),
        if (_videoError != null)
          Container(
            color: OmniColors.bgDeepest,
            alignment: Alignment.center,
            padding: const EdgeInsets.all(16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  _videoError!,
                  style: const TextStyle(color: OmniColors.textPrimary, fontSize: 13),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 10),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (_activeIndex != -1)
                      ElevatedButton(
                        onPressed: () => _surfChannel(1),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: OmniColors.accent,
                          foregroundColor: OmniColors.accentInk,
                          minimumSize: const Size(0, 34),
                        ),
                        child: const Text('Next'),
                      ),
                    if (_activeIndex != -1) const SizedBox(width: 8),
                    OutlinedButton(
                      onPressed: () {
                        if (_activeIndex != -1) _playChannelAt(_activeIndex);
                      },
                      style: OutlinedButton.styleFrom(
                        foregroundColor: OmniColors.textPrimary,
                        side: const BorderSide(color: OmniColors.borderStrong),
                        minimumSize: const Size(0, 34),
                      ),
                      child: const Text('Retry'),
                    ),
                  ],
                ),
              ],
            ),
          ),
      ],
    );

    final controls = Container(
      color: OmniColors.bgDeepest,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (!_isLiveStream && initialized && dur.inMilliseconds > 0)
            Row(
              children: [
                Expanded(
                  child: SliderTheme(
                    data: SliderTheme.of(context).copyWith(
                      trackHeight: 3,
                      thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
                    ),
                    child: Slider(
                      value: pos.inMilliseconds.clamp(0, dur.inMilliseconds).toDouble(),
                      max: dur.inMilliseconds.toDouble(),
                      activeColor: OmniColors.accent,
                      inactiveColor: OmniColors.bgRaised,
                      onChanged: (v) => ctrl.seekTo(Duration(milliseconds: v.toInt())),
                    ),
                  ),
                ),
                Text(
                  '${_formatDuration(pos)} / ${_formatDuration(dur)}',
                  style: const TextStyle(
                    fontFamily: 'monospace',
                    fontSize: 11,
                    color: OmniColors.textSecondary,
                  ),
                ),
              ],
            ),
          Row(
            children: [
              IconButton(
                onPressed: _togglePlayPause,
                icon: Icon(isPlaying ? Icons.pause : Icons.play_arrow, color: OmniColors.accent),
              ),
              IconButton(
                onPressed: () => _surfChannel(-1),
                icon: const Icon(Icons.skip_previous, color: OmniColors.textSecondary),
              ),
              IconButton(
                onPressed: () => _surfChannel(1),
                icon: const Icon(Icons.skip_next, color: OmniColors.textSecondary),
              ),
              IconButton(
                onPressed: _toggleMute,
                icon: Icon(
                  _muted ? Icons.volume_off : Icons.volume_up,
                  color: OmniColors.textSecondary,
                ),
              ),
              const Spacer(),
              IconButton(
                onPressed: _toggleFullscreen,
                icon: Icon(
                  _fullscreen ? Icons.fullscreen_exit : Icons.fullscreen,
                  color: OmniColors.textSecondary,
                ),
              ),
            ],
          ),
        ],
      ),
    );

    if (expanded) {
      return Column(
        children: [
          Expanded(child: Container(color: Colors.black, child: videoBox)),
          controls,
        ],
      );
    }

    final size = MediaQuery.of(context).size;
    final maxPlayerH = (size.height * 0.34).clamp(160.0, 260.0);
    final playerH = (size.width * 9 / 16).clamp(160.0, maxPlayerH);

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        SizedBox(
          height: playerH,
          width: double.infinity,
          child: Container(color: Colors.black, child: videoBox),
        ),
        controls,
        const Divider(height: 1, color: OmniColors.border),
      ],
    );
  }

  Widget _buildLiveTvTab() {
    final displayed = _displayedChannels;
    final categories = _categories;
    final isLandscape = MediaQuery.of(context).orientation == Orientation.landscape;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
          child: Column(
            children: [
              TextField(
                controller: _searchCtrl,
                onChanged: (_) => setState(() {}),
                style: const TextStyle(fontSize: 13, color: OmniColors.textPrimary),
                decoration: InputDecoration(
                  hintText: 'Search channels',
                  hintStyle: const TextStyle(color: OmniColors.textMuted),
                  prefixIcon: const Icon(Icons.search, size: 18, color: OmniColors.textMuted),
                  suffixIcon: _searchCtrl.text.isNotEmpty
                      ? IconButton(
                          icon: const Icon(Icons.close, size: 16, color: OmniColors.textSecondary),
                          onPressed: () {
                            _searchCtrl.clear();
                            setState(() {});
                          },
                        )
                      : null,
                  filled: true,
                  fillColor: OmniColors.bgDeepest,
                  contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  enabledBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(8),
                    borderSide: const BorderSide(color: OmniColors.border),
                  ),
                  focusedBorder: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(8),
                    borderSide: const BorderSide(color: OmniColors.accent),
                  ),
                ),
              ),
              const SizedBox(height: 8),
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
                    return InkWell(
                      onTap: () => setState(() {
                        _selectedCategory = cat;
                        _activeIndex = -1;
                      }),
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: active ? OmniColors.bgRaised : OmniColors.bgSurface,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: active ? OmniColors.accent : OmniColors.border,
                          ),
                        ),
                        child: Text(
                          '$cat ($count)',
                          style: TextStyle(
                            fontSize: 12,
                            color: active ? OmniColors.textPrimary : OmniColors.textSecondary,
                          ),
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: _loadingChannels
              ? const Center(child: CircularProgressIndicator(color: OmniColors.accent))
              : displayed.isEmpty
                  ? const Center(
                      child: Text('No channels found', style: TextStyle(color: OmniColors.textMuted)),
                    )
                  : GridView.builder(
                      padding: const EdgeInsets.all(12),
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: isLandscape ? 3 : 2,
                        mainAxisSpacing: 10,
                        crossAxisSpacing: 10,
                        childAspectRatio: 1.35,
                      ),
                      itemCount: displayed.length,
                      itemBuilder: (context, idx) {
                        final ch = displayed[idx];
                        final isActive = idx == _activeIndex;
                        final isFav = _favorites.contains(ch.url);
                        final initials = ch.name.length >= 2
                            ? ch.name.substring(0, 2).toUpperCase()
                            : 'TV';
                        return InkWell(
                          onTap: () => _playChannelAt(idx),
                          borderRadius: BorderRadius.circular(10),
                          child: Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: isActive ? OmniColors.bgRaised : OmniColors.bgSurface,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: isActive ? OmniColors.accent : OmniColors.border,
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
                                          color: OmniColors.bgDeepest,
                                          borderRadius: BorderRadius.circular(6),
                                        ),
                                        alignment: Alignment.center,
                                        child: ch.logo.startsWith('http')
                                            ? Image.network(
                                                ch.logo,
                                                fit: BoxFit.contain,
                                                width: 52,
                                                height: 36,
                                                errorBuilder: (_, _, _) => Text(
                                                  initials,
                                                  style: const TextStyle(
                                                    fontFamily: 'monospace',
                                                    color: OmniColors.textMuted,
                                                  ),
                                                ),
                                              )
                                            : Text(
                                                initials,
                                                style: const TextStyle(
                                                  fontFamily: 'monospace',
                                                  color: OmniColors.textMuted,
                                                ),
                                              ),
                                      ),
                                      Positioned(
                                        top: 2,
                                        right: 2,
                                        child: GestureDetector(
                                          onTap: () {
                                            setState(() {
                                              if (isFav) {
                                                _favorites.remove(ch.url);
                                              } else {
                                                _favorites.add(ch.url);
                                              }
                                            });
                                            _saveFavorites();
                                          },
                                          child: Icon(
                                            isFav ? Icons.star : Icons.star_border,
                                            size: 18,
                                            color: isFav ? OmniColors.accent : OmniColors.textMuted,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  ch.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w500,
                                    color: OmniColors.textPrimary,
                                  ),
                                ),
                                Text(
                                  ch.group,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 11, color: OmniColors.textMuted),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
        ),
      ],
    );
  }

  Widget _buildLocalTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        ElevatedButton.icon(
          onPressed: _pickLocalVideo,
          style: ElevatedButton.styleFrom(
            backgroundColor: OmniColors.accent,
            foregroundColor: OmniColors.accentInk,
            minimumSize: const Size(double.infinity, 44),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          ),
          icon: const Icon(Icons.video_library_outlined),
          label: const Text('Open video from phone', style: TextStyle(fontWeight: FontWeight.w600)),
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: OmniColors.bgSurface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: OmniColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Play stream URL',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: OmniColors.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _streamUrlCtrl,
                      style: const TextStyle(fontSize: 13, color: OmniColors.textPrimary),
                      decoration: InputDecoration(
                        hintText: 'https://.../stream.m3u8',
                        hintStyle: const TextStyle(color: OmniColors.textMuted),
                        filled: true,
                        fillColor: OmniColors.bgDeepest,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: const BorderSide(color: OmniColors.border),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: const BorderSide(color: OmniColors.accent),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _playCustomUrl,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: OmniColors.bgRaised,
                      foregroundColor: OmniColors.textPrimary,
                      minimumSize: const Size(0, 40),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('Play'),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (_recentFiles.isNotEmpty) ...[
          const SizedBox(height: 16),
          const Text(
            'Recent local videos',
            style: TextStyle(fontSize: 13, color: OmniColors.textSecondary),
          ),
          const SizedBox(height: 8),
          for (final path in _recentFiles)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.movie_outlined, color: OmniColors.accent),
              title: Text(
                path.split(Platform.pathSeparator).last,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 13, color: OmniColors.textPrimary),
              ),
              onTap: () => _playLocalFile(path),
            ),
        ],
      ],
    );
  }

  Widget _buildSettingsTab() {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Material(
          color: OmniColors.bgSurface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
            side: const BorderSide(color: OmniColors.border),
          ),
          child: SwitchListTile(
            value: _kidsMode,
            activeThumbColor: OmniColors.accent,
            title: const Text('Kids safe mode', style: TextStyle(color: OmniColors.textPrimary)),
            subtitle: const Text(
              'Show only Cartoons, Kids, Nature, and Science channels',
              style: TextStyle(fontSize: 12, color: OmniColors.textSecondary),
            ),
            onChanged: (v) async {
              setState(() {
                _kidsMode = v;
                _selectedCategory = 'All';
                _activeIndex = -1;
              });
              final prefs = await SharedPreferences.getInstance();
              await prefs.setBool('kids_mode', v);
            },
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: OmniColors.bgSurface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: OmniColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Import M3U playlist URL',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: OmniColors.textPrimary,
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _m3uUrlCtrl,
                      style: const TextStyle(fontSize: 13, color: OmniColors.textPrimary),
                      decoration: InputDecoration(
                        hintText: 'https://.../playlist.m3u',
                        hintStyle: const TextStyle(color: OmniColors.textMuted),
                        filled: true,
                        fillColor: OmniColors.bgDeepest,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: const BorderSide(color: OmniColors.border),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _importM3uFromUrl,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: OmniColors.accent,
                      foregroundColor: OmniColors.accentInk,
                      minimumSize: const Size(0, 40),
                    ),
                    child: const Text('Import'),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: OmniColors.bgSurface,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: OmniColors.border),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Sync from OmniPlayer PC',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: OmniColors.textPrimary,
                ),
              ),
              const SizedBox(height: 4),
              const Text(
                'Enter the LAN URL from OmniPlayer Settings on your computer.',
                style: TextStyle(fontSize: 12, color: OmniColors.textSecondary),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _serverCtrl,
                      style: const TextStyle(
                        fontFamily: 'monospace',
                        fontSize: 13,
                        color: OmniColors.textPrimary,
                      ),
                      decoration: InputDecoration(
                        filled: true,
                        fillColor: OmniColors.bgDeepest,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                          borderSide: const BorderSide(color: OmniColors.border),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _syncFromPcServer,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: OmniColors.bgRaised,
                      foregroundColor: OmniColors.textPrimary,
                      minimumSize: const Size(0, 40),
                    ),
                    child: const Text('Sync'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ],
    );
  }
}
