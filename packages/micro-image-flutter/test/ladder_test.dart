import 'package:flutter_test/flutter_test.dart';
import 'package:micro_image/src/ladder.dart';

void main() {
  group('ladderRung', () {
    test('picks the narrowest width that covers the box', () {
      expect(ladderRung(1170, null), 1200);
      expect(ladderRung(540, null), 600);
    });

    test('takes an exact rung as itself', () {
      expect(ladderRung(1200, null), 1200);
    });

    test('ignores floating-point noise above a rung', () {
      expect(ladderRung(400 * 3.0 + 1e-9, null), 1200);
    });

    test('moves up a rung for a real fraction of a pixel', () {
      expect(ladderRung(1200.5, null), 1300);
    });

    test('handles a fractional device pixel ratio', () {
      // a 411.43-point-wide box at 2.625 needs 1080 pixels
      expect(ladderRung(411.43 * 2.625, null), 1100);
    });

    test('stops at the intrinsic width', () {
      expect(ladderRung(1170, 1500), 1200);
      expect(ladderRung(1600, 1500), 1500);
    });

    test('stops at the ceiling', () {
      expect(ladderRung(2400, null), 1900);
      expect(ladderRung(2400, 5272), 1900);
    });

    test('never asks for less than the first rung', () {
      expect(ladderRung(1, null), 100);
    });
  });
}
