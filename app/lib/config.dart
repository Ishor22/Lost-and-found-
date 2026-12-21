/// Backend base URL (the production Vercel deployment by default).
/// Override for local development:
///   flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8080
const String apiBaseUrl = String.fromEnvironment('API_BASE_URL', defaultValue: 'https://found-and-lost-red.vercel.app');
const String apiPrefix = '$apiBaseUrl/api/v1';
