import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import '../models.dart';
import '../theme.dart';

/// Compact card: small square photo on the left, name, location and description on the right.
/// Found and lost items use exactly the same card.
class ListingCard extends StatelessWidget {
  const ListingCard({super.key, required this.listing, required this.onTap, this.showStatus = false, this.note, this.trailing});
  final Listing listing;
  final VoidCallback onTap;
  final bool showStatus;

  /// Admin lists: one extra line instead of the description.
  final String? note;

  /// Admin lists: a button at the right edge.
  final Widget? trailing;

  static const photoSize = 96.0;

  /// One line: a long specific location is shortened, the district after it stays readable.
  Widget _where() {
    Text line(String s) => Text(s, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: AppColors.text));
    final text = listing.locationText ?? 'Location not specified', tail = ', ${listing.district}';
    if (listing.district == null || !text.endsWith(tail)) return line(text);
    return LayoutBuilder(
      builder: (_, box) => Row(children: [
        Flexible(child: line(text.substring(0, text.length - tail.length))),
        ConstrainedBox(constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6), child: line(tail)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l = listing;
    final distance = l.distanceText;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox.square(
                dimension: photoSize,
                child: Stack(fit: StackFit.expand, children: [
                  _photo(l),
                  if (l.isDemo) const Align(alignment: Alignment.bottomCenter, child: DemoLabel(width: photoSize))
                  else if (l.sample != null) const Align(alignment: Alignment.bottomCenter, child: SampleLabel(width: photoSize)),
                ]),
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(
                    child: Text(l.title,
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 18, height: 1.3, fontWeight: FontWeight.w700, color: AppColors.text)),
                  ),
                  if (note != null && l.isHidden) const Pill.bad('hidden'),
                  if (showStatus && l.status != 'active') Pill.grey(l.status),
                  if (distance != null) Pill(distance),
                ]),
                const SizedBox(height: 4),
                Row(children: [
                  const Icon(Icons.location_on, size: 18, color: AppColors.green),
                  const SizedBox(width: 6),
                  Expanded(child: _where()),
                ]),
                if (note != null) ...[
                  const SizedBox(height: 4),
                  Text(note!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, height: 1.35, color: AppColors.textMuted)),
                ] else if (l.description.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(l.description,
                      maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, height: 1.35, color: AppColors.textMuted)),
                ],
              ]),
            ),
            if (trailing != null) SizedBox(height: photoSize, child: Center(child: trailing)),
          ]),
        ),
      ),
    );
  }

  Widget _photo(Listing l) {
    Widget empty(IconData icon) => ColoredBox(color: AppColors.placeholder, child: Icon(icon, color: const Color(0xFF9AA69E)));
    final url = l.thumbUrl ?? l.sample?.url;
    if (url == null) return empty(Icons.image_outlined);
    return CachedNetworkImage(
      imageUrl: url,
      fit: BoxFit.cover,
      memCacheWidth: 300,
      placeholder: (_, _) => const ColoredBox(color: AppColors.placeholder),
      errorWidget: (_, _, _) => empty(Icons.broken_image_outlined),
    );
  }
}

/// Small rounded label at the right of a card's title.
class Pill extends StatelessWidget {
  const Pill(this.text, {super.key}) : background = AppColors.badge, foreground = AppColors.greenDark;
  const Pill.grey(this.text, {super.key}) : background = AppColors.placeholder, foreground = AppColors.textMuted;
  const Pill.bad(this.text, {super.key}) : background = AppColors.dangerLight, foreground = AppColors.danger;
  final String text;
  final Color background, foreground;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(left: 8),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: ShapeDecoration(color: background, shape: const StadiumBorder()),
        child: Text(text, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: foreground)),
      );
}

/// Marks example listings so nobody mistakes them for a real report.
class DemoLabel extends StatelessWidget {
  const DemoLabel({super.key, this.width});
  final double? width;

  @override
  Widget build(BuildContext context) => Container(
        width: width,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
        decoration: BoxDecoration(color: AppColors.demo, borderRadius: width == null ? BorderRadius.circular(99) : null),
        child: const Text('DEMO',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12, height: 1.33, letterSpacing: 0.7, fontWeight: FontWeight.w800, color: AppColors.demoText)),
      );
}

/// Marks a sample picture, so nobody takes it for a photo of the real item.
class SampleLabel extends StatelessWidget {
  const SampleLabel({super.key, this.width});
  final double? width;

  @override
  Widget build(BuildContext context) => Container(
        width: width,
        padding: width == null ? const EdgeInsets.symmetric(horizontal: 14, vertical: 5) : const EdgeInsets.symmetric(vertical: 2),
        decoration: BoxDecoration(color: AppColors.greenDark, borderRadius: width == null ? BorderRadius.circular(99) : null),
        child: Text('SAMPLE',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: width == null ? 15 : 12, height: 1.33, letterSpacing: 0.7, fontWeight: FontWeight.w800, color: Colors.white)),
      );
}
