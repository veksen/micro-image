import 'dart:math' as math;

/// The ladder steps by 100px and stops at [_ladderCeiling], whatever the
/// source width. Same values as the web component's `srcset` ladder.
const _ladderStep = 100;

/// The widest width the ladder offers.
const _ladderCeiling = 1900;

/// Candidate widths, closed by the intrinsic width when it is known.
///
/// Mirrors `ladderWidths` in `packages/micro-image-image/src/image.component.tsx`;
/// both are pinned by `packages/micro-image-image/src/vectors.json`. Using the
/// same widths means a Flutter app asks the proxy for widths the web already
/// asks for, instead of minting a cache entry per device size.
List<int> ladderWidths(int? intrinsicWidth) {
  final top = math.min(intrinsicWidth ?? _ladderCeiling, _ladderCeiling);
  return [for (var width = _ladderStep; width < top; width += _ladderStep) width, top];
}

/// The narrowest ladder width that covers [physicalWidth] pixels, or the
/// widest one when none does.
///
/// A browser makes this choice from `srcset`; Flutter has to make it itself.
/// [physicalWidth] is a logical width times the device pixel ratio, so it is a
/// float, and 400 × 3.0 can land a hair above 1200. Without the tolerance that
/// would select 1300 and double the proxy's work for nothing.
int ladderRung(double physicalWidth, int? intrinsicWidth) {
  final needed = (physicalWidth - 1e-6).ceil();
  final widths = ladderWidths(intrinsicWidth);
  return widths.firstWhere((width) => width >= needed, orElse: () => widths.last);
}
