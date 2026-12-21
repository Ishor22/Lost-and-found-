import 'package:flutter/foundation.dart';
import '../api/api_client.dart';
import '../models.dart';

class AuthState extends ChangeNotifier {
  AuthState(this.api) {
    api.onSessionExpired = () {
      user = null;
      notifyListeners();
    };
  }
  final ApiClient api;
  AppUser? user;
  bool loading = true;
  bool get loggedIn => user != null;

  Future<void> restore() async {
    await api.loadTokens();
    if (api.hasSession) {
      try {
        user = AppUser.fromJson((await api.get('/auth/me'))['user']);
      } on ApiException catch (e) {
        if (e.status == 401 || e.status == 403) await api.clearTokens();
      }
    }
    loading = false;
    notifyListeners();
  }

  Future<void> _finish(Map<String, dynamic> j) async {
    await api.saveTokens(j['accessToken'], j['refreshToken']);
    user = AppUser.fromJson(j['user']);
    notifyListeners();
  }

  Future<void> login(String email, String password) async =>
      _finish(await api.post('/auth/login', {'email': email, 'password': password}));

  Future<void> register(String name, String email, String password, {String? phone}) async => _finish(await api
      .post('/auth/register', {'displayName': name, 'email': email, 'password': password, if (phone != null && phone.isNotEmpty) 'phone': phone}));

  Future<void> logout() async {
    await api.clearTokens();
    user = null;
    notifyListeners();
  }
}
