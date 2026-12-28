import 'dart:async';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import '../config.dart';
import '../models.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.code, this.status});
  final String message;
  final String? code;
  final int? status;
  @override
  String toString() => message;
}

/// Thin REST client. Stores tokens in encrypted storage and refreshes the access token transparently.
class ApiClient {
  ApiClient({FlutterSecureStorage? storage, http.Client? client})
      : _storage = storage ?? const FlutterSecureStorage(),
        _http = client ?? http.Client();

  final FlutterSecureStorage _storage;
  final http.Client _http;
  String? _access, _refresh;
  Future<bool>? _refreshing;
  void Function()? onSessionExpired;

  /// Called when the server refuses an action for this account's role.
  void Function()? onForbidden;

  Future<void> loadTokens() async {
    _access = await _storage.read(key: 'access');
    _refresh = await _storage.read(key: 'refresh');
  }

  bool get hasSession => _refresh != null;

  Future<void> saveTokens(String access, String refresh) async {
    _access = access;
    _refresh = refresh;
    await _storage.write(key: 'access', value: access);
    await _storage.write(key: 'refresh', value: refresh);
  }

  Future<void> clearTokens() async {
    final r = _refresh;
    _access = _refresh = null;
    await _storage.delete(key: 'access');
    await _storage.delete(key: 'refresh');
    if (r != null) {
      try {
        await _http.post(Uri.parse('$apiPrefix/auth/logout'),
            headers: {'Content-Type': 'application/json'}, body: jsonEncode({'refreshToken': r}));
      } catch (_) {}
    }
  }

  Uri _uri(String path, [Map<String, dynamic>? q]) {
    final params = <String, String>{};
    q?.forEach((k, v) {
      if (v != null && '$v'.isNotEmpty) params[k] = '$v';
    });
    return Uri.parse('$apiPrefix$path').replace(queryParameters: params.isEmpty ? null : params);
  }

  Future<bool> _refreshTokens() {
    return _refreshing ??= () async {
      try {
        if (_refresh == null) return false;
        final res = await _http.post(Uri.parse('$apiPrefix/auth/refresh'),
            headers: {'Content-Type': 'application/json'}, body: jsonEncode({'refreshToken': _refresh}));
        if (res.statusCode != 200) return false;
        final j = jsonDecode(res.body);
        await saveTokens(j['accessToken'], j['refreshToken']);
        return true;
      } catch (_) {
        return false;
      } finally {
        _refreshing = null;
      }
    }();
  }

  Future<Map<String, dynamic>> _send(Future<http.Response> Function(Map<String, String> headers) go,
      {bool retry = true}) async {
    http.Response res;
    try {
      res = await go({if (_access != null) 'Authorization': 'Bearer $_access'}).timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw ApiException('The server took too long to respond. Please try again.');
    } catch (_) {
      throw ApiException('Cannot reach the server. Check your internet connection.');
    }
    if (res.statusCode == 401 && retry && _refresh != null && await _refreshTokens()) {
      return _send(go, retry: false);
    }
    Map<String, dynamic> body = {};
    if (res.body.isNotEmpty) {
      try {
        body = jsonDecode(res.body) as Map<String, dynamic>;
      } catch (_) {}
    }
    if (res.statusCode >= 400) {
      if (res.statusCode == 401 && _refresh != null) {
        await clearTokens();
        onSessionExpired?.call();
      }
      if (res.statusCode == 403 && body['code'] == 'forbidden') onForbidden?.call();
      throw ApiException(body['error'] ?? 'Something went wrong (${res.statusCode})',
          code: body['code'], status: res.statusCode);
    }
    return body;
  }

  Future<Map<String, dynamic>> get(String path, [Map<String, dynamic>? q]) =>
      _send((h) => _http.get(_uri(path, q), headers: h));

  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body]) => _send((h) =>
      _http.post(_uri(path), headers: {...h, 'Content-Type': 'application/json'}, body: jsonEncode(body ?? {})));

  Future<Map<String, dynamic>> delete(String path) => _send((h) => _http.delete(_uri(path), headers: h));

  Future<Map<String, dynamic>> multipart(String method, String path, Map<String, String> fields, XFile? image) =>
      _send((h) async {
        final req = http.MultipartRequest(method, _uri(path))..headers.addAll(h)..fields.addAll(fields);
        if (image != null) {
          req.files.add(http.MultipartFile.fromBytes('image', await image.readAsBytes(), filename: image.name));
        }
        return http.Response.fromStream(await _http.send(req));
      });

  // ---- Typed helpers -------------------------------------------------------
  Future<List<LocationItem>> locations({int? parentId, String? search, String? kind}) async {
    final j = await get('/locations', {'parentId': parentId, 'search': search, 'kind': kind, 'limit': 100});
    return (j['items'] as List).map((e) => LocationItem.fromJson(e)).toList();
  }

  /// All districts of Nepal.
  Future<List<LocationItem>> districts() => locations(kind: 'district');

  /// The sample picture for an item name, or null when there is no fitting one.
  Future<SamplePicture?> sampleFor(String title, String category) async =>
      SamplePicture.from((await get('/samples/match', {'title': title, 'category': category}))['sample']);

  Future<ListingPage> listings({
    String? type, String? q, String? category, int? from, bool mine = false, String? status, int page = 1, int pageSize = 20, Area? area,
  }) async {
    final j = await get('/listings', {
      'type': type, 'q': q, 'category': category, 'from': from, 'mine': mine ? 'true' : null,
      'status': status, 'page': page, 'pageSize': pageSize, ...?area?.query,
    });
    return ListingPage((j['items'] as List).map((e) => Listing.fromJson(e)).toList(), j['total'] ?? 0);
  }

  Future<Listing> listing(String id, {int? from}) async =>
      Listing.fromJson((await get('/listings/$id', {'from': from}))['listing']);
}
