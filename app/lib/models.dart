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
    this.isDemo = false,
  });
  final String id, type, title, category, description, status, posterName, contactPreference;
  final DateTime createdAt;
  final bool isOwner, canCall, canMessage;

  /// Example listing added by the administrator, not a real report.
  final bool isDemo;
  final String? eventDate, imageUrl, thumbUrl, province, district, municipality, place, customPlace, locationLabel, phone, removedReason;
  final int? locationId;
  final double? distanceKm, matchScore;
  final bool? showPhone;

  bool get isLost => type == 'lost';

  /// Approximate distance such as "2 km", or null when it cannot be calculated (never invented).
  String? get distanceText {
    final d = distanceKm;
    if (d == null) return null;
    return d < 1 ? '< 1 km' : '${d.round()} km';
  }

  /// "New Baneshwor, Kathmandu" / "Pokhara, Kaski" / "Lalitpur", for cards.
  String? get shortLocation => _join([place ?? customPlace ?? _shortMunicipality, district]) ?? province ?? locationLabel;

  /// Like [shortLocation] but also keeps the poster's own description of the spot.
  String? get detailLocation => _join([customPlace, place ?? _shortMunicipality, district]) ?? province ?? locationLabel;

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
      matchScore: (j['matchScore'] as num?)?.toDouble(),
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
