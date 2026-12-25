import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models.dart';

/// The user's manually chosen area (filter) and place (nearby order). Stored on the device only; GPS is never used.
class BrowseState extends ChangeNotifier {
  LocationItem? location;
  Area? area;

  Future<void> restore() async {
    final p = await SharedPreferences.getInstance();
    final raw = p.getString('browse_location');
    if (raw != null) {
      try {
        location = LocationItem.fromJson(jsonDecode(raw));
      } catch (_) {}
    }
    final savedArea = p.getString('browse_area');
    if (savedArea != null) {
      try {
        area = Area.fromJson(jsonDecode(savedArea));
      } catch (_) {}
    }
    notifyListeners();
  }

  Future<void> setArea(Area? a) async {
    area = a;
    notifyListeners();
    final p = await SharedPreferences.getInstance();
    a == null ? await p.remove('browse_area') : await p.setString('browse_area', jsonEncode(a.toJson()));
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
