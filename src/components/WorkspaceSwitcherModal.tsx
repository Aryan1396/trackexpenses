import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Workspace } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';

interface WorkspaceSwitcherModalProps {
  visible: boolean;
  theme: ThemePalette;
  workspaces: Workspace[];
  activeWorkspaceId: number;
  onSelectWorkspace: (ws: Workspace) => Promise<void>;
  onCreateBusiness: (name: string) => Promise<void>;
  onClose: () => void;
}

export function WorkspaceSwitcherModal({
  visible,
  theme,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateBusiness,
  onClose,
}: WorkspaceSwitcherModalProps) {
  const [adding, setAdding] = useState(false);
  const [bizName, setBizName] = useState('');

  const handleCreate = async () => {
    const clean = bizName.trim();
    if (!clean) return;
    await onCreateBusiness(clean);
    setBizName('');
    setAdding(false);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Switch Workspace
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.bgSubtle }]}
            >
              <Ionicons name="close" size={16} color={theme.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={styles.list}>
            {workspaces.map((ws) => {
              const active = ws.id === activeWorkspaceId;
              return (
                <Pressable
                  key={ws.id}
                  onPress={async () => {
                    await onSelectWorkspace(ws);
                    onClose();
                  }}
                  style={[
                    styles.row,
                    {
                      backgroundColor: active ? `${theme.mainComp}14` : theme.bgSubtle,
                      borderColor: active ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <View style={[styles.iconBox, { backgroundColor: theme.bgCard }]}>
                    <Ionicons
                      name={ws.type === 'business' ? 'storefront-outline' : 'person-outline'}
                      size={18}
                      color={theme.mainComp}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.wsName, { color: theme.textPrimary }]}>
                      {ws.name}
                    </Text>
                    <Text style={[styles.wsType, { color: theme.textSecondary }]}>
                      {ws.type === 'business' ? 'Business Workspace' : 'Personal Workspace'}
                    </Text>
                  </View>
                  {active && (
                    <Ionicons name="checkmark-circle" size={20} color={theme.mainComp} />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {!adding ? (
            <Pressable
              onPress={() => setAdding(true)}
              style={[
                styles.addBtn,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border },
              ]}
            >
              <Ionicons name="add" size={18} color={theme.mainComp} />
              <Text style={[styles.addBtnText, { color: theme.mainComp }]}>
                Add Business Workspace
              </Text>
            </Pressable>
          ) : (
            <View style={styles.addForm}>
              <TextInput
                value={bizName}
                onChangeText={setBizName}
                placeholder="e.g. Patel General Store"
                placeholderTextColor={theme.textSecondary}
                autoFocus
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
              <View style={styles.addActions}>
                <Pressable
                  onPress={() => {
                    setAdding(false);
                    setBizName('');
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.actionText, { color: theme.textSecondary }]}>
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleCreate}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: theme.mainComp, borderColor: theme.mainComp },
                  ]}
                >
                  <Text style={[styles.actionText, { color: theme.mainCompText }]}>
                    Create
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 17, fontFamily: FONTS.extraBold },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wsName: { fontSize: 14, fontFamily: FONTS.bold },
  wsType: { fontSize: 11, fontFamily: FONTS.medium },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
  },
  addBtnText: { fontSize: 13, fontFamily: FONTS.bold },
  addForm: { gap: 10 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  addActions: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionText: { fontSize: 13, fontFamily: FONTS.bold },
});
