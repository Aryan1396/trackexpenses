import React, { useMemo, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AuditLogEntry, BusinessParty, BusinessStaffMember } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise } from '../domain/money';
import { parseAndReconcilePartiesCsv, parseStrictRupees, ParsedPartyImportRow } from '../domain/importReconcile';
import { StaffRole } from '../domain/staffRoles';
import { formatTime } from '../utils/format';

interface BusinessToolsScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  businessName: string;
  staff: BusinessStaffMember[];
  auditLogs: AuditLogEntry[];
  existingParties: BusinessParty[];
  onAddStaff: (input: {
    workspaceId: number;
    name: string;
    phone?: string;
    role: StaffRole;
  }) => Promise<void>;
  onImportParties: (rows: ParsedPartyImportRow[]) => Promise<number>;
  onBack: () => void;
}

export function BusinessToolsScreen({
  theme,
  currency,
  workspaceId,
  businessName,
  staff,
  auditLogs,
  existingParties,
  onAddStaff,
  onImportParties,
  onBack,
}: BusinessToolsScreenProps) {
  const [staffModal, setStaffModal] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>('manager');

  const [csvText, setCsvText] = useState('');
  const [importStatus, setImportStatus] = useState('');
  const [rowPartyName, setRowPartyName] = useState('');
  const [rowAmount, setRowAmount] = useState('');
  const [rowType, setRowType] = useState<'customer' | 'supplier'>('customer');
  const [rowDirection, setRowDirection] = useState<'Receivable' | 'Payable'>('Receivable');
  const [rowError, setRowError] = useState('');

  const preview = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseAndReconcilePartiesCsv(csvText, existingParties);
  }, [csvText, existingParties]);

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
        <Pressable
          onPress={onBack}
          style={[
            styles.backBtn,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>
            {businessName}
          </Text>
        </Pressable>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
          Staff, Import &amp; Audit
        </Text>
      </View>

      {/* Staff Roles */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Staff Access ({staff.length})
          </Text>
          <Pressable onPress={() => setStaffModal(true)}>
            <Text style={[styles.linkText, { color: theme.mainComp }]}>+ Add Staff</Text>
          </Pressable>
        </View>
        {staff.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Add managers, employees, or accountants. Staff never see your Personal workspace.
          </Text>
        ) : (
          staff.map((s, idx) => (
            <View
              key={s.id}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  {s.name}
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {s.phone || 'No phone'}
                </Text>
              </View>
              <View style={[styles.rolePill, { backgroundColor: theme.bgSubtle }]}>
                <Text style={[styles.roleText, { color: theme.mainComp }]}>
                  {s.role.toUpperCase()}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>

      {/* CSV Import & Reconciliation */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Import &amp; Reconcile CSV
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable
              onPress={async () => {
                try {
                  const res = await DocumentPicker.getDocumentAsync({
                    type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'],
                    copyToCacheDirectory: true,
                  });
                  if (!res.canceled && res.assets?.[0]?.uri) {
                    const text = await fetch(res.assets[0].uri).then((r) => r.text());
                    setCsvText(text);
                    setImportStatus('');
                    setRowError('');
                  }
                } catch {
                  setRowError('Could not read the selected CSV file.');
                }
              }}
            >
              <Text style={[styles.backText, { color: theme.mainComp }]}>
                Choose File
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setImportStatus('');
                setRowError('');
                setCsvText(
                  'Party,Type,Phone,Direction,Amount\nRahul Patel,customer,9876543210,Receivable,2500\nMehta Wholesalers,supplier,9898012345,Payable,1200'
                );
              }}
            >
              <Text style={[styles.backText, { color: theme.mainComp }]}>
                Load Sample
              </Text>
            </Pressable>
          </View>
        </View>
        <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
          Add party rows below or paste CSV (`Party,Type,Phone,Direction,Amount`) from Khatabook, OkCredit, or Tracker exports.
        </Text>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <TextInput
            value={rowPartyName}
            onChangeText={setRowPartyName}
            placeholder="Party name"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.input,
              { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
            ]}
          />
          <TextInput
            value={rowAmount}
            onChangeText={(t) => {
              setRowAmount(t);
              setRowError('');
            }}
            keyboardType="numeric"
            placeholder="Amount"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.input,
              { width: 96, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
            ]}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <Pressable
            onPress={() => setRowType((t) => (t === 'customer' ? 'supplier' : 'customer'))}
            style={[styles.roleChip, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
          >
            <Text style={[styles.roleText, { color: theme.textPrimary }]}>
              {rowType === 'customer' ? 'Customer' : 'Supplier'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setRowDirection((d) => (d === 'Receivable' ? 'Payable' : 'Receivable'))}
            style={[styles.roleChip, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
          >
            <Text style={[styles.roleText, { color: theme.textPrimary }]}>
              {rowDirection}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              const name = rowPartyName.trim();
              const amt = parseStrictRupees(rowAmount);
              if (!name) {
                setRowError('Please enter a party name before adding.');
                return;
              }
              if (amt === null || amt <= 0) {
                setRowError('Please enter a valid positive amount (e.g. 500 or 500.50).');
                return;
              }
              setRowError('');
              const escapedName = /[",\n]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name;
              const header = 'Party,Type,Phone,Direction,Amount';
              const line = `${escapedName},${rowType},,${rowDirection},${amt}`;
              setCsvText((prev) => {
                const trimmed = prev.trim();
                if (!trimmed) return `${header}\n${line}`;
                return `${trimmed}\n${line}`;
              });
              setRowPartyName('');
              setRowAmount('');
              setImportStatus('');
            }}
            style={[styles.roleChip, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
          >
            <Text style={[styles.roleText, { color: theme.mainCompText }]}>+ Add Row</Text>
          </Pressable>
        </View>
        {rowError ? (
          <Text style={[styles.itemSub, { color: theme.expense }]}>{rowError}</Text>
        ) : null}
        <TextInput
          value={csvText}
          onChangeText={(t) => {
            setImportStatus('');
            setCsvText(t);
          }}
          multiline
          placeholder={'Party,Type,Phone,Direction,Amount\nRahul Patel,customer,9876543210,Receivable,2500'}
          placeholderTextColor={theme.textSecondary}
          style={[
            styles.input,
            {
              minHeight: 84,
              textAlignVertical: 'top',
              backgroundColor: theme.bgSubtle,
              borderColor: theme.border,
              color: theme.textPrimary,
            },
          ]}
        />
        {preview && (
          <View style={{ gap: 6 }}>
            <Text style={[styles.itemSub, { color: theme.textPrimary }]}>
              Preview: {preview.newCount} new • {preview.duplicateCount} duplicate(s) skipped •{' '}
              Receivable {formatPaise(preview.totalReceivablePaise, currency)} • Payable{' '}
              {formatPaise(preview.totalPayablePaise, currency)}
            </Text>
            {preview.invalidCount > 0 && (
              <Text style={[styles.itemSub, { color: theme.expense }]}>
                {preview.invalidCount} invalid row(s) skipped:{' '}
                {preview.invalidRows.map((r) => `Line ${r.line} (${r.reason})`).join('; ')}
              </Text>
            )}
            {preview.newCount > 0 && (
              <Pressable
                onPress={async () => {
                  const imported = await onImportParties(preview.rows);
                  setImportStatus(`Imported ${imported} party record(s) atomically.`);
                  setCsvText('');
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.primaryBtnText, { color: theme.mainCompText }]}>
                  Confirm &amp; Import {preview.newCount}{' '}
                  {preview.newCount === 1 ? 'Party' : 'Parties'}
                </Text>
              </Pressable>
            )}
          </View>
        )}
        {importStatus ? (
          <Text style={[styles.itemSub, { color: theme.income }]}>{importStatus}</Text>
        ) : null}
      </View>

      {/* Audit Log */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
          Audit History ({auditLogs.length})
        </Text>
        {auditLogs.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No audit events recorded in this workspace yet.
          </Text>
        ) : (
          auditLogs.slice(0, 15).map((log, idx) => (
            <View
              key={log.id}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  {log.entityType.replace('_', ' ')} • {log.action}
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {log.createdAt.slice(0, 10)}
                  {formatTime(log.createdAt) ? ` • ${formatTime(log.createdAt)}` : ''}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>

      {/* Add Staff Modal */}
      <Modal
        visible={staffModal}
        transparent
        animationType="fade"
        onRequestClose={() => setStaffModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Add Staff Member
            </Text>
            <TextInput
              value={staffName}
              onChangeText={setStaffName}
              autoFocus
              placeholder="Staff name"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={staffPhone}
              onChangeText={setStaffPhone}
              keyboardType="phone-pad"
              placeholder="Phone number (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(['manager', 'employee', 'accountant'] as StaffRole[]).map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setStaffRole(r)}
                  style={[
                    styles.roleChip,
                    {
                      backgroundColor: staffRole === r ? theme.mainComp : theme.bgSubtle,
                      borderColor: staffRole === r ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.roleText,
                      { color: staffRole === r ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {r.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setStaffModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!staffName.trim()) return;
                  await onAddStaff({
                    workspaceId,
                    name: staffName.trim(),
                    phone: staffPhone.trim(),
                    role: staffRole,
                  });
                  setStaffName('');
                  setStaffPhone('');
                  setStaffModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  topHeader: { gap: 10 },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backText: { fontSize: 13, fontFamily: FONTS.bold },
  pageTitle: { fontSize: 22, fontFamily: FONTS.extraBold },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontFamily: FONTS.extraBold },
  linkText: { fontSize: 13, fontFamily: FONTS.bold },
  emptyText: { fontSize: 12, fontFamily: FONTS.medium },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
  },
  itemTitle: { fontSize: 13, fontFamily: FONTS.bold },
  itemSub: { fontSize: 12, fontFamily: FONTS.medium },
  rolePill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  roleChip: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 8,
    alignItems: 'center',
  },
  roleText: { fontSize: 11, fontFamily: FONTS.extraBold },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13,
    fontFamily: FONTS.semiBold,
  },
  primaryBtn: {
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 13, fontFamily: FONTS.bold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontFamily: FONTS.extraBold },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalBtnText: { fontSize: 13, fontFamily: FONTS.bold },
});
