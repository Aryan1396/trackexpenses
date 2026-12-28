import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COUNTRY_PHONE_OPTIONS, getCountryPhoneOption } from '../domain/phone';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';

interface PhoneNumberInputProps {
  theme: ThemePalette;
  countryCode: string;
  onChangeCountryCode: (code: string) => void;
  phone: string;
  onChangePhone: (phone: string) => void;
  label?: string;
  onPickContacts?: () => void;
}

export function PhoneNumberInput({
  theme,
  countryCode,
  onChangeCountryCode,
  phone,
  onChangePhone,
  label,
  onPickContacts,
}: PhoneNumberInputProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');

  const selectedCountry = useMemo(
    () => getCountryPhoneOption(countryCode),
    [countryCode]
  );

  const filteredCountries = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRY_PHONE_OPTIONS;
    return COUNTRY_PHONE_OPTIONS.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.includes(q)
    );
  }, [search]);

  return (
    <View style={styles.wrap}>
      {label ? (
        <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      ) : null}

      <Pressable
        onPress={() => {
          setSearch('');
          setPickerOpen(true);
        }}
        style={[
          styles.dropdownBtn,
          { backgroundColor: theme.bgSubtle, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.dropdownText, { color: theme.textPrimary }]}>
          {selectedCountry.flag} {selectedCountry.name} ({selectedCountry.code})
        </Text>
        <Ionicons name="chevron-down" size={17} color={theme.textSecondary} />
      </Pressable>

      <View style={styles.row}>
        <TextInput
          value={countryCode}
          onChangeText={(t) => {
            const digits = t.replace(/\D+/g, '').slice(0, 4);
            onChangeCountryCode(digits ? `+${digits}` : '+');
          }}
          keyboardType="phone-pad"
          placeholder="+91"
          placeholderTextColor={theme.textSecondary}
          style={[
            styles.codeInput,
            {
              backgroundColor: theme.bgSubtle,
              borderColor: theme.border,
              color: theme.textPrimary,
            },
          ]}
        />
        <TextInput
          value={phone}
          onChangeText={(t) => onChangePhone(t.replace(/\D+/g, '').slice(0, selectedCountry.maxDigits))}
          keyboardType="phone-pad"
          maxLength={selectedCountry.maxDigits}
          placeholder={`e.g. ${selectedCountry.example}`}
          placeholderTextColor={theme.textSecondary}
          style={[
            styles.phoneInput,
            {
              backgroundColor: theme.bgSubtle,
              borderColor: theme.border,
              color: theme.textPrimary,
            },
          ]}
        />
        {onPickContacts ? (
          <Pressable
            onPress={onPickContacts}
            style={[
              styles.contactsBtn,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border },
            ]}
          >
            <Ionicons name="people-outline" size={16} color={theme.mainComp} />
            <Text style={[styles.contactsText, { color: theme.mainComp }]}>Contacts</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Select Country
              </Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={theme.textSecondary} />
              </Pressable>
            </View>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search country or code (e.g. India, +91)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.searchInput,
                {
                  backgroundColor: theme.bgSubtle,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />
            <ScrollView style={{ maxHeight: 320 }}>
              {filteredCountries.map((c) => {
                const active = c.code === countryCode;
                return (
                  <Pressable
                    key={`${c.code}-${c.name}`}
                    onPress={() => {
                      onChangeCountryCode(c.code);
                      setPickerOpen(false);
                    }}
                    style={[
                      styles.optionRow,
                      active && { backgroundColor: theme.bgSubtle },
                    ]}
                  >
                    <Text style={[styles.optionName, { color: theme.textPrimary }]}>
                      {c.flag} {c.name}
                    </Text>
                    <Text style={[styles.optionCode, { color: theme.mainComp }]}>
                      {c.code}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  label: {
    fontSize: 10.5,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.7,
  },
  dropdownBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownText: {
    fontSize: 13.5,
    fontFamily: FONTS.bold,
  },
  row: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  codeInput: {
    width: 64,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9.5,
    textAlign: 'center',
    fontSize: 14,
    fontFamily: FONTS.extraBold,
  },
  phoneInput: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9.5,
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  contactsBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9.5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  contactsText: {
    fontSize: 12,
    fontFamily: FONTS.extraBold,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '76%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 16,
    fontFamily: FONTS.extraBold,
  },
  searchInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  optionName: {
    fontSize: 13.5,
    fontFamily: FONTS.bold,
  },
  optionCode: {
    fontSize: 13,
    fontFamily: FONTS.extraBold,
  },
});
