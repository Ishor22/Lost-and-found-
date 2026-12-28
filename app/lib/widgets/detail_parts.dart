import 'dart:math' as math;
import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';
import '../models.dart';
import '../theme.dart';
import 'listing_card.dart';

/// Photo and details of a listing. Wide screens show them side by side, phones in portrait show the photo on top.
class DetailLayout extends StatelessWidget {
  const DetailLayout({super.key, required this.listing, required this.details});
  final Listing listing;
  final Widget details;

  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
        final hasPhoto = listing.imageUrl != null || listing.sample != null;
        if (box.maxWidth >= 600 && box.maxWidth > box.maxHeight) {
          return Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (hasPhoto) SizedBox(width: box.maxWidth * 0.43, child: ListingPhoto(listing)),
            Expanded(child: SafeArea(top: false, left: !hasPhoto, child: SingleChildScrollView(child: details))),
          ]);
        }
        return SingleChildScrollView(
          child: SafeArea(
            top: false,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (hasPhoto) SizedBox(height: math.min(box.maxWidth * 0.8, box.maxHeight * 0.5), child: ListingPhoto(listing)),
              details,
            ]),
          ),
        );
      });
}

/// Large photo; a tap opens it full screen.
class ListingPhoto extends StatelessWidget {
  const ListingPhoto(this.listing, {super.key});
  final Listing listing;

  Widget _sample(SamplePicture s) => Semantics(
        label: 'Sample picture: ${s.name}',
        child: Stack(fit: StackFit.expand, children: [
          CachedNetworkImage(
            imageUrl: s.url,
            fit: BoxFit.cover,
            placeholder: (_, _) => const ColoredBox(color: AppColors.placeholder),
            errorWidget: (_, _, _) => const ColoredBox(color: AppColors.placeholder, child: Icon(Icons.broken_image_outlined, size: 40)),
          ),
          const Positioned(left: 16, top: 16, child: SampleLabel()),
        ]),
      );

  @override
  Widget build(BuildContext context) => listing.imageUrl == null ? _sample(listing.sample!) : Semantics(
        button: true,
        label: 'Photo of ${listing.title}, open full screen',
        child: GestureDetector(
          onTap: () => showDialog(
            context: context,
            builder: (ctx) => Dialog.fullscreen(
              child: Stack(children: [
                InteractiveViewer(child: Center(child: CachedNetworkImage(imageUrl: listing.imageUrl!))),
                Positioned(top: 8, right: 8, child: SafeArea(child: IconButton.filledTonal(tooltip: 'Close', icon: const Icon(Icons.close), onPressed: () => Navigator.pop(ctx)))),
              ]),
            ),
          ),
          child: CachedNetworkImage(
            imageUrl: listing.imageUrl!,
            fit: BoxFit.cover,
            placeholder: (_, _) => const ColoredBox(color: AppColors.placeholder),
            errorWidget: (_, _, _) => const ColoredBox(color: AppColors.placeholder, child: Icon(Icons.broken_image_outlined, size: 40)),
          ),
        ),
      );
}

/// Explains the SAMPLE badge on the details page.
class SampleNote extends StatelessWidget {
  const SampleNote({super.key});
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(top: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: AppColors.demo, borderRadius: BorderRadius.circular(12)),
        child: const Text('Sample picture. It only shows the kind of item and is not a photo of this item.',
            style: TextStyle(fontSize: 15, height: 1.35, color: AppColors.demoText)),
      );
}

/// Green icon with a line of text.
class FactRow extends StatelessWidget {
  const FactRow(this.icon, this.text, {super.key});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 22, color: AppColors.green),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(fontSize: 16, height: 1.35, color: AppColors.text))),
        ]),
      );
}
