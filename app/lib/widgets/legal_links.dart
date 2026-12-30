import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';
import '../config.dart';
import '../utils.dart';

/// Opens a public page of the website (privacy policy, terms) in the phone's browser.
Future<void> openWebPage(BuildContext context, String path) async {
  if (!await launchUrl(Uri.parse('$apiBaseUrl/$path'), mode: LaunchMode.externalApplication) && context.mounted) {
    showSnack(context, 'Could not open the browser.');
  }
}

/// "Privacy Policy · Terms of Use"
class LegalLinks extends StatelessWidget {
  const LegalLinks({super.key});

  @override
  Widget build(BuildContext context) => Wrap(alignment: WrapAlignment.center, children: [
        TextButton(onPressed: () => openWebPage(context, 'privacy-policy'), child: const Text('Privacy Policy')),
        TextButton(onPressed: () => openWebPage(context, 'terms'), child: const Text('Terms of Use')),
      ]);
}
