import 'config.dart';

class AppUser {
  AppUser({required this.id, required this.email, required this.displayName, this.phone, required this.role});
  final String id, email, displayName, role;
  final String? phone;
  bool get isAdmin => role == 'admin';
  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
      id: j['id'], email: j['email'], displayName: j['displayName'], phone: j['phone'], role: j['role']);
}

class LocationItem {
  LocationItem({required this.id, required this.kind, required this.name, this.path, this.hasCoordinates = false});
  final int id;
  final String kind, name;
  final String? path;
  final bool hasCoordinates;
  String get label => path ?? name;
  factory LocationItem.fromJson(Map<String, dynamic> j) => LocationItem(
      id: j['id'], kind: j['kind'], name: j['name'], path: j['path'], hasCoordinates: j['hasCoordinates'] == true);
  Map<String, dynamic> toJson() => {'id': id, 'kind': kind, 'name': name, 'path': path, 'hasCoordinates': hasCoordinates};
}

/// The area chosen with "Select Area": a district and, when wanted, words of the specific location.
class Area {
  Area(this.district, [this.place = '']);
  final LocationItem district;
  final String place;
  String get label => [if (place.isNotEmpty) place, district.name].join(', ');
  Map<String, dynamic> get query => {'districtId': district.id, 'place': place};

  /// Throws when the saved area comes from an older version and has no district.
  factory Area.fromJson(Map<String, dynamic> j) => Area(LocationItem.fromJson(j['district']), j['place'] ?? '');
  Map<String, dynamic> toJson() => {'district': district.toJson(), 'place': place};
}

/// The one built-in picture for a kind of item. It is never a photo of the real item and is always marked as SAMPLE.
class SamplePicture {
  SamplePicture({required this.key, required this.name, required this.url});
  final String key, name, url;
  static SamplePicture? from(Map<String, dynamic>? j) =>
      j == null ? null : SamplePicture(key: j['key'], name: j['name'], url: Uri.parse(apiBaseUrl).resolve(j['url']).toString());
}

class Category {
  const Category(this.key, this.label);
  final String key, label;
}

const categories = [
  Category('mobile_phones', 'Mobile phones'),
  Category('wallets', 'Wallets'),
  Category('bags', 'Bags'),
  Category('documents', 'Documents'),
  Category('keys', 'Keys'),
  Category('jewelry', 'Jewelry'),
  Category('money', 'Money'),
  Category('vehicles', 'Vehicles'),
  Category('pets', 'Pets'),
  Category('other', 'Other'),
];
String categoryLabel(String key) => categories.firstWhere((c) => c.key == key, orElse: () => categories.last).label;

class Listing {
  Listing({
    required this.id, required this.type, required this.title, required this.category, required this.description,
    required this.status, required this.createdAt, required this.isOwner, required this.posterName,
    this.eventDate, this.imageUrl, this.thumbUrl, this.distanceKm, this.locationId, this.province, this.district,
    this.municipality, this.place, this.customPlace, this.locationLabel, required this.contactPreference,
    required this.canCall, required this.canMessage, this.phone, this.showPhone, this.removedReason, this.matchScore,
    this.isDemo = false, this.isHidden = false, this.ownerEmail, this.districtId, this.sample,
  });
  final String id, type, title, category, description, status, posterName, contactPreference;
  final DateTime createdAt;
  final bool isOwner, canCall, canMessage;

  /// Example listing added by the administrator, not a real report.
  final bool isDemo;

  /// Hidden by an administrator. Only the owner and administrators receive this.
  final bool isHidden;

  /// Only in the admin lists.
  final String? ownerEmail;
  final String? eventDate, imageUrl, thumbUrl, province, district, municipality, place, customPlace, locationLabel, phone, removedReason;
  final int? locationId, districtId;

  /// Set when the poster had no photo. Then [imageUrl] and [thumbUrl] are null.
  final SamplePicture? sample;
  final double? distanceKm, matchScore;
  final bool? showPhone;

  bool get isLost => type == 'lost';

  /// Approximate distance such as "2 km", or null when it cannot be calculated (never invented).
  String? get distanceText {
    final d = distanceKm;
    if (d == null) return null;
    return d < 1 ? '< 1 km' : '${d.round()} km';
  }

  /// The poster's own description of the spot. Older listings have a place or a municipality instead.
  String? get specificLocation => customPlace ?? place ?? _shortMunicipality;

  /// "New Baneshwor, Kathmandu" / "Pokhara, Kaski" / "Lalitpur"
  String? get locationText => _join([specificLocation, district]) ?? province ?? locationLabel;

  String? get _shortMunicipality =>
      municipality?.replaceFirst(RegExp(r' (Sub-Metropolitan City|Metropolitan City|Rural Municipality|Municipality)$'), '');

  static String? _join(List<String?> parts) {
    final unique = <String>[];
    for (final p in parts) {
      if (p != null && p.isNotEmpty && !unique.any((u) => u.toLowerCase() == p.toLowerCase())) unique.add(p);
    }
    return unique.isEmpty ? null : unique.join(', ');
  }

  factory Listing.fromJson(Map<String, dynamic> j) {
    final loc = (j['location'] ?? {}) as Map<String, dynamic>;
    final c = (j['contact'] ?? {}) as Map<String, dynamic>;
    return Listing(
      id: j['id'], type: j['type'], title: j['title'], category: j['category'], description: j['description'] ?? '',
      status: j['status'], createdAt: DateTime.parse(j['createdAt']).toLocal(), isOwner: j['isOwner'] == true, isDemo: j['isDemo'] == true,
      posterName: j['posterName'] ?? '', eventDate: j['eventDate'], imageUrl: j['imageUrl'], thumbUrl: j['thumbUrl'],
      distanceKm: (j['distanceKm'] as num?)?.toDouble(), locationId: loc['id'], province: loc['province'],
      district: loc['district'], municipality: loc['municipality'], place: loc['place'], customPlace: loc['customPlace'],
      locationLabel: loc['label'], contactPreference: c['preference'] ?? 'message', canCall: c['canCall'] == true,
      canMessage: c['canMessage'] != false, phone: c['phone'], showPhone: c['showPhone'], removedReason: j['removedReason'],
      isHidden: j['removedAt'] != null, districtId: loc['districtId'], sample: SamplePicture.from(j['sample']), ownerEmail: j['ownerEmail'], matchScore: (j['matchScore'] as num?)?.toDouble(),
    );
  }
}

class ListingPage {
  ListingPage(this.items, this.total);
  final List<Listing> items;
  final int total;
}

class ConversationSummary {
  ConversationSummary({required this.id, required this.listingId, required this.listingTitle, required this.otherName,
    this.lastMessage, required this.unread, required this.lastMessageAt});
  final String id, listingId, listingTitle, otherName;
  final String? lastMessage;
  final int unread;
  final DateTime lastMessageAt;
  factory ConversationSummary.fromJson(Map<String, dynamic> j) => ConversationSummary(
      id: j['id'], listingId: j['listingId'], listingTitle: j['listingTitle'], otherName: j['otherName'],
      lastMessage: j['lastMessage'], unread: j['unread'] ?? 0, lastMessageAt: DateTime.parse(j['lastMessageAt']).toLocal());
}

class ChatMessage {
  ChatMessage({required this.id, required this.body, required this.createdAt, required this.mine});
  final String id, body;
  final DateTime createdAt;
  final bool mine;
  factory ChatMessage.fromJson(Map<String, dynamic> j) => ChatMessage(
      id: j['id'], body: j['body'], createdAt: DateTime.parse(j['createdAt']).toLocal(), mine: j['mine'] == true);
}

class AppNotification {
  AppNotification({required this.id, required this.kind, required this.title, required this.body, this.listingId,
    this.conversationId, required this.read, required this.createdAt});
  final String id, kind, title, body;
  final String? listingId, conversationId;
  final bool read;
  final DateTime createdAt;
  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
      id: j['id'], kind: j['kind'], title: j['title'], body: j['body'] ?? '', listingId: j['listingId'],
      conversationId: j['conversationId'], read: j['read'] == true, createdAt: DateTime.parse(j['createdAt']).toLocal());
}

/// An account as shown to administrators.
class AdminUser {
  AdminUser({required this.id, required this.email, required this.displayName, this.phone, required this.role, required this.suspended,
    this.suspendedReason, required this.listings, required this.createdAt});
  final String id, email, displayName, role;
  final String? phone, suspendedReason;
  final bool suspended;
  final int listings;
  final DateTime createdAt;
  bool get isAdmin => role == 'admin';

  /// example.com is reserved for tests and can never be a real person's address.
  bool get isTest => RegExp(r'@example\.(com|org|net)$', caseSensitive: false).hasMatch(email);
  factory AdminUser.fromJson(Map<String, dynamic> j) => AdminUser(
      id: j['id'], email: j['email'], displayName: j['displayName'], phone: j['phone'], role: j['role'], suspended: j['suspended'] == true,
      suspendedReason: j['suspendedReason'], listings: j['listings'] ?? 0, createdAt: DateTime.parse(j['createdAt']).toLocal());
}

class AdminReport {
  AdminReport({required this.id, required this.targetType, required this.targetId, this.targetLabel, required this.reason, required this.status,
    required this.reporterEmail, this.adminNote, required this.createdAt});
  final String id, targetType, targetId, reason, status, reporterEmail;
  final String? targetLabel, adminNote;
  final DateTime createdAt;
  factory AdminReport.fromJson(Map<String, dynamic> j) => AdminReport(
      id: j['id'], targetType: j['targetType'], targetId: j['targetId'], targetLabel: j['targetLabel'], reason: j['reason'], status: j['status'],
      reporterEmail: j['reporterEmail'], adminNote: j['adminNote'], createdAt: DateTime.parse(j['createdAt']).toLocal());
}
