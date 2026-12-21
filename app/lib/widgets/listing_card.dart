import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import '../models.dart';
import '../utils.dart';

/// Compact card: small photo on the left, details on the right.
class ListingCard extends StatelessWidget {
  const ListingCard({super.key, required this.listing, required this.onTap, this.showStatus = false});
  final Listing listing;
  final VoidCallback onTap;
  final bool showStatus;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final l = listing;
    final distance = l.distanceText;
    return Card(
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: SizedBox(
                width: 76,
                height: 76,
                child: l.thumbUrl == null
                    ? ColoredBox(color: t.colorScheme.surfaceContainerHighest, child: Icon(Icons.image_outlined, color: t.colorScheme.outline))
                    : CachedNetworkImage(
                        imageUrl: l.thumbUrl!,
                        fit: BoxFit.cover,
                        memCacheWidth: 240,
                        placeholder: (_, _) => ColoredBox(color: t.colorScheme.surfaceContainerHighest),
                        errorWidget: (_, _, _) => ColoredBox(color: t.colorScheme.surfaceContainerHighest, child: Icon(Icons.broken_image_outlined, color: t.colorScheme.outline)),
                      ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(l.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 2),
                Row(children: [
                  Icon(Icons.place_outlined, size: 14, color: t.colorScheme.outline),
                  const SizedBox(width: 3),
                  Expanded(
                    child: Text(l.locationLabel ?? 'Location not specified',
                        maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                  ),
                ]),
                if (l.description.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(l.description, maxLines: 2, overflow: TextOverflow.ellipsis, style: t.textTheme.bodySmall),
                ],
                const SizedBox(height: 4),
                Row(children: [
                  if (distance != null)
                    Text(distance, style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.primary, fontWeight: FontWeight.w700)),
                  const Spacer(),
                  if (showStatus && l.status != 'active')
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: Chip(label: Text(l.status), visualDensity: VisualDensity.compact, padding: EdgeInsets.zero, labelStyle: t.textTheme.labelSmall),
                    ),
                  Text(timeAgo(l.createdAt), style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.outline)),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
