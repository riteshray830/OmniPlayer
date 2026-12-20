import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:omniplayer_mobile/main.dart';

void main() {
  testWidgets('OmniPlayer Mobile renders bottom tabs and switches views',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(412, 915);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(const OmniPlayerMobileApp());
    await tester.pump();

    expect(find.text('OmniPlayer'), findsOneWidget);
    expect(find.text('Live TV'), findsOneWidget);
    expect(find.text('Local'), findsOneWidget);
    expect(find.text('Settings'), findsOneWidget);

    await tester.tap(find.text('Local'));
    await tester.pump();
    expect(find.text('Open video from phone'), findsOneWidget);
    expect(find.text('Play stream URL'), findsOneWidget);

    await tester.tap(find.text('Settings'));
    await tester.pump();
    expect(find.text('Kids safe mode'), findsOneWidget);
    expect(find.text('Import M3U playlist URL'), findsOneWidget);
  });
}
