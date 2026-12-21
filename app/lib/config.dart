/// Backend base URL. Set at build time:
///   flutter build apk --dart-define=API_BASE_URL=https://api.example.com
/// The default targets the Android emulator's view of a server on the dev machine.
const String apiBaseUrl = String.fromEnvironment('API_BASE_URL', defaultValue: 'http://10.0.2.2:8080');
const String apiPrefix = '$apiBaseUrl/api/v1';
