import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
  existingNames,
  onClose,
  onCreate,
}: NewCategoryModalProps) {
  const [selectedEmoji, setSelectedEmoji] = useState('🐶');
  const [name, setName] = useState('');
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
      emoji: selectedEmoji.trim() || '📦',
      color: MULTI_COLORS[existingNames.length % MULTI_COLORS.length],
      monthlyBudget: 0,
    });
    setName('');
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

          <View style={styles.emojiHeaderRow}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Pick or Type Any Emoji
            </Text>
            <TextInput
              value={selectedEmoji}
              onChangeText={(t) => {
                if (t.length === 0) {
                  setSelectedEmoji('');
                  return;
                }
                const chars = Array.from(t);
                setSelectedEmoji(chars[chars.length - 1] ?? '📦');
              }}
              placeholder="😀"
              style={[
                styles.customEmojiInput,
                {
                  backgroundColor: theme.bgSubtle,
                  borderColor: theme.mainComp,
                  color: theme.textPrimary,
                },
              ]}
            />
          </View>
          <ScrollView
            style={styles.emojiScroll}
            showsVerticalScrollIndicator={false}
          >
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
          </ScrollView>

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
  emojiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  customEmojiInput: {
    width: 48,
    height: 40,
    borderRadius: 12,
    borderWidth: 1.5,
    textAlign: 'center',
    fontSize: 20,
    padding: 0,
  },
  emojiScroll: {
    maxHeight: 156,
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
