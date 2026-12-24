import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import '../models.dart';
import '../theme.dart';

/// Compact card: small square photo on the left, name, location and description on the right.
/// Found and lost items use exactly the same card.
class ListingCard extends StatelessWidget {
  const ListingCard({super.key, required this.listing, required this.onTap, this.showStatus = false});
  final Listing listing;
  final VoidCallback onTap;
  final bool showStatus;

  static const photoSize = 96.0;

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
                  if (l.isDemo) const Align(alignment: Alignment.bottomCenter, child: DemoLabel(width: photoSize)),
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
                  if (showStatus && l.status != 'active') _pill(l.status, AppColors.placeholder, AppColors.textMuted),
                  if (distance != null) _pill(distance, AppColors.badge, AppColors.greenDark),
                ]),
                const SizedBox(height: 4),
                Row(children: [
                  const Icon(Icons.location_on, size: 18, color: AppColors.green),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(l.shortLocation ?? 'Location not specified',
                        maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: AppColors.text)),
                  ),
                ]),
                if (l.description.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(l.description,
                      maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, height: 1.35, color: AppColors.textMuted)),
                ],
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _photo(Listing l) {
    Widget empty(IconData icon) => ColoredBox(color: AppColors.placeholder, child: Icon(icon, color: const Color(0xFF9AA69E)));
    if (l.thumbUrl == null) return empty(Icons.image_outlined);
    return CachedNetworkImage(
      imageUrl: l.thumbUrl!,
      fit: BoxFit.cover,
      memCacheWidth: 300,
      placeholder: (_, _) => const ColoredBox(color: AppColors.placeholder),
      errorWidget: (_, _, _) => empty(Icons.broken_image_outlined),
    );
  }

  Widget _pill(String text, Color background, Color foreground) => Container(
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
