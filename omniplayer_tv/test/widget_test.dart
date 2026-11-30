import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:omniplayer_tv/main.dart';

void main() {
  testWidgets('OmniPlayer TV renders top bar and guide', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(1280, 720);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(const OmniPlayerTvApp());
    await tester.pump();

    expect(find.text('OmniPlayer'), findsOneWidget);
    expect(find.text('TV Guide'), findsOneWidget);
    expect(find.text('Theater'), findsOneWidget);
    expect(find.text('Settings'), findsOneWidget);
    expect(find.text('Select a channel'), findsOneWidget);

    await tester.tap(find.text('Settings'));
    await tester.pump();

    expect(find.text('Sync channels from OmniPlayer PC'), findsOneWidget);
    expect(find.text('Kids safe mode'), findsOneWidget);
  });
}
