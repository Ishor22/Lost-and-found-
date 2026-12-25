import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

/// Colours of the Found & Lost design (green and white).
abstract final class AppColors {
  static const green = Color(0xFF028536);
  static const greenDark = Color(0xFF026B2D);
  static const badge = Color(0xFFDAF6E1);
  static const selected = Color(0xFFE8F8EB);
  static const text = Color(0xFF111613);
  static const textMuted = Color(0xFF4A524D);
  static const border = Color(0xFFE6EAE7);
  static const demo = Color(0xFFFFE9B0);
  static const demoText = Color(0xFF5C4300);
  static const placeholder = Color(0xFFEEF2EF);
  static const danger = Color(0xFFBA1A1A);
  static const dangerLight = Color(0xFFFDECEA);
}

ThemeData appTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: AppColors.green).copyWith(
    primary: AppColors.green,
    onPrimary: Colors.white,
    primaryContainer: AppColors.badge,
    onPrimaryContainer: AppColors.greenDark,
    surface: Colors.white,
    onSurface: AppColors.text,
    onSurfaceVariant: AppColors.textMuted,
    outlineVariant: AppColors.border,
    surfaceContainerHighest: AppColors.placeholder,
  );
  const buttonSize = Size.fromHeight(52);
  const buttonText = TextStyle(fontSize: 16, fontWeight: FontWeight.w700);
  return ThemeData(
    useMaterial3: true,
    typography: Typography.material2021(englishLike: Typography.englishLike2021.apply(letterSpacingFactor: 0)),
    colorScheme: scheme,
    scaffoldBackgroundColor: Colors.white,
    appBarTheme: const AppBarTheme(
      backgroundColor: AppColors.green,
      foregroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      systemOverlayStyle: SystemUiOverlayStyle.light,
      titleTextStyle: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      surfaceTintColor: Colors.transparent,
      elevation: 1.5,
      shadowColor: const Color(0x33000000),
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: AppColors.border)),
    ),
    inputDecorationTheme: InputDecorationTheme(border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)), isDense: true),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: buttonSize, shape: const StadiumBorder(), textStyle: buttonText)),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: buttonSize,
        shape: const StadiumBorder(),
        side: const BorderSide(color: AppColors.green, width: 1.5),
        foregroundColor: AppColors.green,
        textStyle: buttonText,
      ),
    ),
  );
}
