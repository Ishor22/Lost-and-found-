import 'dart:async';
import 'package:flutter/widgets.dart';
import '../api/api_client.dart';
import '../models.dart';

/// Polls for in-app notifications while the app is open (no background service, no tracking).
class NotificationsState extends ChangeNotifier with WidgetsBindingObserver {
  NotificationsState(this.api) {
    WidgetsBinding.instance.addObserver(this);
  }
  final ApiClient api;
  Timer? _timer;
  int unread = 0;
  List<AppNotification> items = [];

  void start() {
    _timer?.cancel();
    refresh();
    _timer = Timer.periodic(const Duration(seconds: 60), (_) => refresh());
  }

  void stop() {
    _timer?.cancel();
    _timer = null;
    unread = 0;
    items = [];
    notifyListeners();
  }

  Future<void> refresh() async {
    try {
      final j = await api.get('/notifications');
      unread = j['unread'] ?? 0;
      items = (j['items'] as List).map((e) => AppNotification.fromJson(e)).toList();
      notifyListeners();
    } catch (_) {/* transient errors are ignored; next poll retries */}
  }

  Future<void> markAllRead() async {
    await api.post('/notifications/read', {});
    await refresh();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (_timer == null) return;
    if (state == AppLifecycleState.resumed) {
      start();
    } else {
      _timer?.cancel();
      _timer = Timer.periodic(const Duration(minutes: 10), (_) => refresh());
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }
}
