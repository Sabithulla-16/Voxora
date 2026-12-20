import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../widgets/voxora_back_header.dart';
import '../onboarding/number_rules.dart';
import '../../services/voxora_api.dart';
import 'contacts_repository.dart';

class AddContactScreen extends StatefulWidget {
  const AddContactScreen({
    required this.api,
    required this.repository,
    required this.onContactSaved,
    super.key,
  });

  final VoxoraApi api;
  final ContactsRepository repository;
  final ValueChanged<VoxoraContact> onContactSaved;

  @override
  State<AddContactScreen> createState() => _AddContactScreenState();
}

class _AddContactScreenState extends State<AddContactScreen> {
  final _numberController = TextEditingController();
  final _nameController = TextEditingController();
  String? _ownNumber;
  String? _error;
  NumberLookupResult? _lookup;
  bool _isLoadingAccount = true;
  bool _isSearching = false;
  bool _isSaving = false;

  String get _digits => _numberController.text.replaceAll(RegExp(r'\D'), '');
  String get _formattedNumber => '+91 ${formatVoxoraNumber(_digits)}';

  @override
  void initState() {
    super.initState();
    _loadAccountNumber();
  }

  @override
  void dispose() {
    _numberController.dispose();
    _nameController.dispose();
    super.dispose();
  }

  Future<void> _loadAccountNumber() async {
    try {
      final number = await widget.api.lastActiveNumber();
      if (!mounted) return;
      setState(() {
        _ownNumber = number;
        _isLoadingAccount = false;
        if (number == null || number.isEmpty) {
          _error =
              'Could not verify the signed-in account. Please sign in again.';
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _isLoadingAccount = false;
        _error = 'Could not verify the signed-in account: $error';
      });
    }
  }

  void _onNumberChanged(String value) {
    final digits = value.replaceAll(RegExp(r'\D'), '');
    final formatted = formatVoxoraNumber(digits);
    if (formatted != value) {
      _numberController.value = TextEditingValue(
        text: formatted,
        selection: TextSelection.collapsed(offset: formatted.length),
      );
    }
    setState(() {
      _lookup = null;
      _error = null;
    });
  }

  Future<void> _search() async {
    final validationError = validateVoxoraNumber(_digits);
    if (validationError != null) {
      setState(() => _error = validationError);
      return;
    }
    if (_isLoadingAccount || _ownNumber == null) {
      setState(
        () =>
            _error ??= 'Could not verify the signed-in account. Please retry.',
      );
      return;
    }
    if (_matchesNumber(_digits, _ownNumber!)) {
      setState(() {
        _lookup = null;
        _error = 'You cannot add your own Voxora number.';
      });
      return;
    }

    setState(() {
      _isSearching = true;
      _lookup = null;
      _error = null;
    });
    try {
      final existing = await widget.repository.getContactByNumber(_digits);
      if (existing != null) {
        if (mounted) widget.onContactSaved(existing);
        return;
      }

      final digits = _digits;
      final number = '+91 ${digits.substring(0, 4)} ${digits.substring(4)}';
      final result = await widget.api.lookupNumber(number);
      if (!mounted) return;
      if (!result.exists) {
        setState(() => _error = 'No Voxora account was found for this number.');
        return;
      }
      setState(() {
        _lookup = result;
        _nameController.text = result.profile?.displayName?.trim() ?? '';
      });
    } catch (error) {
      if (mounted) {
        setState(() => _error = 'Could not look up this number: $error');
      }
    } finally {
      if (mounted) setState(() => _isSearching = false);
    }
  }

  Future<void> _save() async {
    final result = _lookup;
    if (result == null || !result.exists) return;
    final number = _formattedNumber;
    final profile = result.profile;
    final name = _nameController.text.trim().isNotEmpty
        ? _nameController.text.trim()
        : profile?.displayName?.trim().isNotEmpty == true
        ? profile!.displayName!.trim()
        : number;
    final initials = _initials(name);

    setState(() {
      _isSaving = true;
      _error = null;
    });
    try {
      final contact = await widget.repository.addContact(
        VoxoraContact(
          id: 'contact-${DateTime.now().microsecondsSinceEpoch}',
          name: name,
          phoneNumber: number,
          avatarInitials: initials,
          status: profile?.about,
          about: profile?.about,
          avatarKind: profile?.avatarKind,
          avatarValue: profile?.avatarValue,
        ),
      );
      if (mounted) widget.onContactSaved(contact);
    } catch (error) {
      if (mounted) {
        setState(() => _error = 'Could not save this contact: $error');
      }
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final result = _lookup;
    final profile = result?.profile;
    final previewName = _nameController.text.trim().isNotEmpty
        ? _nameController.text.trim()
        : profile?.displayName?.trim().isNotEmpty == true
        ? profile!.displayName!.trim()
        : _formattedNumber;
    final preview = result == null
        ? null
        : VoxoraContact(
            id: 'preview',
            name: previewName,
            phoneNumber: _formattedNumber,
            status: profile?.about,
            about: profile?.about,
            avatarKind: profile?.avatarKind,
            avatarValue: profile?.avatarValue,
            avatarInitials: _initials(previewName),
          );

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            const VoxoraBackHeader(title: 'Add Contact'),
            Expanded(
              child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 32),
          children: [
            Text(
              'Find someone on Voxora',
              style: Theme.of(
                context,
              ).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 8),
            Text(
              'Search one Voxora number at a time. Your address book is not uploaded.',
              style: Theme.of(
                context,
              ).textTheme.bodyMedium?.copyWith(color: colors.secondary),
            ),
            const SizedBox(height: 22),
            TextField(
              key: const ValueKey('contacts.add.number'),
              controller: _numberController,
              onChanged: _onNumberChanged,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.search,
              inputFormatters: [
                FilteringTextInputFormatter.allow(RegExp(r'[\d +()-]')),
              ],
              onSubmitted: (_) => _search(),
              decoration: InputDecoration(
                labelText: 'Voxora number',
                prefixText: '+91 ',
                hintText: '8400 123 456',
                prefixIcon: const Icon(Icons.phone_outlined),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(
                _error!,
                key: const ValueKey('contacts.add.error'),
                style: TextStyle(color: colors.error),
              ),
            ],
            const SizedBox(height: 14),
            FilledButton.icon(
              key: const ValueKey('contacts.add.search'),
              onPressed: _isSearching || _isSaving || _isLoadingAccount
                  ? null
                  : _search,
              icon: _isSearching
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.search_rounded),
              label: Text(_isSearching ? 'Searching...' : 'Search Voxora'),
            ),
            if (preview != null) ...[
              const SizedBox(height: 26),
              Card(
                elevation: 0,
                color: colors.surface,
                shape: RoundedRectangleBorder(
                  side: BorderSide(color: colors.outlineVariant),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    children: [
                      CircleAvatar(
                        radius: 34,
                        backgroundColor: colors.primaryContainer,
                        child: Text(
                          preview.avatarInitials ?? 'VU',
                          style: TextStyle(
                            color: colors.onPrimaryContainer,
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Text(
                        profile?.displayName?.trim().isNotEmpty == true
                            ? profile!.displayName!.trim()
                            : 'Voxora account found',
                        key: const ValueKey('contacts.add.preview.name'),
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        preview.phoneNumber,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: colors.secondary,
                        ),
                      ),
                      const SizedBox(height: 18),
                      TextField(
                        controller: _nameController,
                        onChanged: (_) => setState(() {}),
                        textCapitalization: TextCapitalization.words,
                        maxLength: 40,
                        decoration: const InputDecoration(
                          labelText: 'Name in your contacts',
                          border: OutlineInputBorder(),
                        ),
                      ),
                      if (profile?.about?.isNotEmpty == true) ...[
                        const SizedBox(height: 4),
                        Text(
                          profile!.about!,
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall
                              ?.copyWith(color: colors.secondary),
                        ),
                      ],
                      const SizedBox(height: 10),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          key: const ValueKey('contacts.add.save'),
                          onPressed: _isSaving ? null : _save,
                          icon: _isSaving
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                )
                              : const Icon(Icons.person_add_alt_1_rounded),
                          label: Text(_isSaving ? 'Saving...' : 'Save contact'),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ],
        ),
            ),
          ],
        ),
      ),
    );
  }
}

bool _matchesNumber(String number, String ownNumber) {
  final digits = number.replaceAll(RegExp(r'\D'), '');
  final ownDigits = ownNumber.replaceAll(RegExp(r'\D'), '');
  return digits == ownDigits ||
      (digits.length >= 10 &&
          ownDigits.length >= 10 &&
          digits.substring(digits.length - 10) ==
              ownDigits.substring(ownDigits.length - 10));
}

String _initials(String value) {
  final words = value
      .trim()
      .split(RegExp(r'\s+'))
      .where((word) => word.isNotEmpty);
  return words.take(2).map((word) => word[0].toUpperCase()).join();
}
