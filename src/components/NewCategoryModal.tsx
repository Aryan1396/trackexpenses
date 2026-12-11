import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { EMOJI_CHOICES, MULTI_COLORS, ThemePalette } from '../theme/colors';

interface NewCategoryModalProps {
  visible: boolean;
  theme: ThemePalette;
  currency: string;
  existingNames: string[];
  onClose: () => void;
  onCreate: (data: {
    name: string;
    emoji: string;
    color: string;
    monthlyBudget: number;
  }) => Promise<void>;
}

export function NewCategoryModal({
  visible,
  theme,
  currency,
  existingNames,
  onClose,
  onCreate,
}: NewCategoryModalProps) {
  const [selectedEmoji, setSelectedEmoji] = useState('🐶');
  const [name, setName] = useState('');
  const [budgetText, setBudgetText] = useState('2000');
  const [error, setError] = useState('');

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a category name.');
      return;
    }
    if (existingNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) {
      setError('A category with this name already exists.');
      return;
    }
    await onCreate({
      name: trimmed,
      emoji: selectedEmoji,
      color: MULTI_COLORS[existingNames.length % MULTI_COLORS.length],
      monthlyBudget: parseInt(budgetText, 10) || 2000,
    });
    setName('');
    setBudgetText('2000');
    setError('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Create Custom Category
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.bgSubtle }]}
            >
              <Text style={[styles.closeText, { color: theme.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          <Text style={[styles.label, { color: theme.textSecondary }]}>Pick Emoji</Text>
          <View style={styles.emojiGrid}>
            {EMOJI_CHOICES.map((emoji) => {
              const active = emoji === selectedEmoji;
              return (
                <Pressable
                  key={emoji}
                  onPress={() => setSelectedEmoji(emoji)}
                  style={[
                    styles.emojiCell,
                    {
                      backgroundColor: active ? theme.bgSubtle : 'transparent',
                      borderColor: active ? theme.mainComp : theme.border,
                      borderWidth: active ? 2 : 1,
                    },
                  ]}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>Category Name</Text>
            <TextInput
              value={name}
              onChangeText={(t) => {
                setError('');
                setName(t);
              }}
              placeholder="e.g. Pets, Gym, Gifts"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgSubtle,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Monthly Budget ({currency})
            </Text>
            <TextInput
              value={budgetText}
              onChangeText={setBudgetText}
              keyboardType="numeric"
              style={[
                styles.input,
                {
                  backgroundColor: theme.bgSubtle,
                  borderColor: theme.border,
                  color: theme.textPrimary,
                },
              ]}
            />
          </View>

          {error ? (
            <Text style={[styles.errorText, { color: theme.expense }]}>{error}</Text>
          ) : null}

          <Pressable
            onPress={handleSave}
            style={[styles.submitBtn, { backgroundColor: theme.mainComp }]}
          >
            <Text style={[styles.submitText, { color: theme.mainCompText }]}>
              Add Category
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    padding: 20,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
  },
  emojiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  emojiCell: {
    width: '14.5%',
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiText: {
    fontSize: 18,
  },
  field: {
    gap: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
  },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  submitText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
