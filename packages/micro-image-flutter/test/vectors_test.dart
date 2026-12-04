import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:micro_image/src/ladder.dart';
import 'package:micro_image/src/url.dart';

/// The same file the web package's `src/vectors.test.ts` asserts against.
/// Dart cannot import the TypeScript, so this file is what keeps the two URL
/// builders and width ladders identical.
final vectors = jsonDecode(
  File('../micro-image-image/src/vectors.json').readAsStringSync(),
) as Map<String, dynamic>;

void main() {
  group('url vectors', () {
    for (final vector in (vectors['url'] as List).cast<Map<String, dynamic>>()) {
      final options = vector['options'] as Map<String, dynamic>;
      test(vector['expected'], () {
        expect(
          generateUrl(
            url: options['url'] as String,
            src: options['src'] as String,
            width: options['width'] as int?,
            format: options['format'] as String?,
            quality: options['quality'] as int?,
            blur: options['blur'] as int?,
          ),
          vector['expected'],
        );
      });
    }
  });

  group('ladder vectors', () {
    for (final vector in (vectors['ladder'] as List).cast<Map<String, dynamic>>()) {
      test('intrinsic width ${vector['intrinsicWidth']}', () {
        expect(ladderWidths(vector['intrinsicWidth'] as int?), vector['widths']);
      });
    }
  });
}
