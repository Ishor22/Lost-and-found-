import 'package:flutter/foundation.dart';
import '../api/api_client.dart';
import '../models.dart';

class AuthState extends ChangeNotifier {
  AuthState(this.api) {
    api.onSessionExpired = () {
      user = null;
      notifyListeners();
    };
    api.onForbidden = () {
      if (user?.isAdmin == true) _checkRole();
    };
  }
  final ApiClient api;
  AppUser? user;
  bool loading = true;
  bool get loggedIn => user != null;

  /// Administrators start in the admin view and may switch to the normal user view and back.
  /// This only selects the screens: the role comes from the server (never from storage on the phone),
  /// and the server checks it again for every admin request.
  bool get adminView => (user?.isAdmin ?? false) && !_userView;
  bool _userView = false;
  void showAdminView(bool show) {
    _userView = !show;
    notifyListeners();
  }

  Future<void> _checkRole() async {
    try {
      user = AppUser.fromJson((await api.get('/auth/me'))['user']);
      notifyListeners();
    } on ApiException catch (_) {/* the next request tries again */}
  }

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

  /// [resume]: the login was needed to post an item or write a message. That continues, also for administrators.
  Future<void> _finish(Map<String, dynamic> j, bool resume) async {
    await api.saveTokens(j['accessToken'], j['refreshToken']);
    user = AppUser.fromJson(j['user']);
    _userView = resume;
    notifyListeners();
  }

  Future<void> login(String email, String password, {bool resume = false}) async =>
      _finish(await api.post('/auth/login', {'email': email, 'password': password}), resume);

  Future<void> register(String name, String email, String password, {String? phone, bool resume = false}) async => _finish(await api
      .post('/auth/register', {'displayName': name, 'email': email, 'password': password, if (phone != null && phone.isNotEmpty) 'phone': phone}), resume);

  Future<void> deleteAccount(String password) async {
    await api.post('/auth/delete-account', {'email': user!.email, 'password': password});
    await logout();
  }

  Future<void> logout() async {
    await api.clearTokens();
    user = null;
    notifyListeners();
  }
}
