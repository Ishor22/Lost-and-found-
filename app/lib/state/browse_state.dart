import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models.dart';

/// The user's manually chosen browsing location. Stored on the device only; GPS is never used.
class BrowseState extends ChangeNotifier {
  LocationItem? location;

  Future<void> restore() async {
    final p = await SharedPreferences.getInstance();
    final raw = p.getString('browse_location');
    if (raw != null) {
      try {
        location = LocationItem.fromJson(jsonDecode(raw));
      } catch (_) {}
    }
    notifyListeners();
  }

  Future<void> set(LocationItem? l) async {
    location = l;
    final p = await SharedPreferences.getInstance();
    if (l == null) {
      await p.remove('browse_location');
    } else {
      await p.setString('browse_location', jsonEncode(l.toJson()));
    }
    notifyListeners();
  }
}
