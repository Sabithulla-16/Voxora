import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:voxora/features/chats/link_preview_card.dart';

void main() {
  testWidgets('renders preview metadata without fetching remote images', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: LinkPreviewCard(
            previewJson:
                '{"url":"https://www.example.com/story",'
                '"title":"A story worth reading",'
                '"description":"Summary text",'
                '"imageUrl":"https://example.com/image.jpg"}',
          ),
        ),
      ),
    );

    expect(find.text('example.com'), findsOneWidget);
    expect(find.text('A story worth reading'), findsOneWidget);
    expect(find.text('Summary text'), findsOneWidget);
    expect(find.byType(Image), findsNothing);
  });

  testWidgets('does not render a preview with a non-HTTPS URL', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: LinkPreviewCard(
            previewJson: '{"url":"http://example.com","title":"Unsafe"}',
          ),
        ),
      ),
    );

    expect(find.text('Unsafe'), findsNothing);
    expect(find.byType(InkWell), findsNothing);
  });
}
