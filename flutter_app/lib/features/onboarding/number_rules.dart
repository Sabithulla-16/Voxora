final _reservedPrefixes = <String>[
  '000',
  '112',
  '911',
  '999',
  '100',
  '101',
  '102',
  '108',
  '00',
];

String extractVoxoraDigits(String input) {
  final digits = input.replaceAll(RegExp(r'\D'), '');
  if (digits.length == 12 && digits.startsWith('91')) {
    return digits.substring(2);
  }
  if (digits.length > 10) {
    return digits.substring(digits.length - 10);
  }
  return digits;
}

String formatVoxoraNumber(String input) {
  final digits = extractVoxoraDigits(input);
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) {
    return '${digits.substring(0, 4)} ${digits.substring(4)}';
  }
  return '${digits.substring(0, 4)} '
      '${digits.substring(4, 7)} ${digits.substring(7, 10)}';
}

String canonicalVoxoraNumber(String input) {
  final digits = extractVoxoraDigits(input);
  if (digits.length != 10) {
    throw ArgumentError.value(input, 'input', 'Expected 10 Voxora digits');
  }
  return '+91 ${digits.substring(0, 4)} ${digits.substring(4)}';
}

String? validateVoxoraNumber(String input) {
  final digits = extractVoxoraDigits(input);
  if (digits.length != 10) {
    return 'Enter a valid 10-digit Voxora number.';
  }
  if (RegExp(r'^(\d)\1{9}$').hasMatch(digits)) {
    return 'Numbers with all identical digits are unusable.';
  }
  for (final prefix in _reservedPrefixes) {
    if (digits.startsWith(prefix)) {
      return 'Number cannot begin with reserved prefix "$prefix".';
    }
  }
  return null;
}
