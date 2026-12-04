import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { catalogText, type Choice } from '@/lib/wineCatalog';

export function ChoiceSheet({ title, options, value, onSelect, onClose, searchPlaceholder, emptyLabel = 'Sin coincidencias' }: {
  title: string;
  options: readonly Choice[];
  value: string;
  onSelect: (choice: Choice) => void;
  onClose: () => void;
  searchPlaceholder?: string;
  emptyLabel?: string;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const search = catalogText(query);
  const matches = !search ? options : options.filter(option =>
    catalogText(option.label).includes(search) || catalogText(option.value).includes(search),
  );

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.overlay, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityElementsHidden importantForAccessibility="no" />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={[styles.title, { color: colors.foreground }]}>{title}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cerrar selector" style={styles.close}>
              <Ionicons name="close" size={22} color={colors.foreground} />
            </Pressable>
          </View>
          {searchPlaceholder ? (
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={searchPlaceholder}
              accessibilityLabel={searchPlaceholder}
              placeholderTextColor={colors.mutedForeground}
              autoCorrect={false}
              style={[styles.search, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
            />
          ) : null}
          <FlatList
            data={matches}
            keyExtractor={option => option.value}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            ListEmptyComponent={<Text style={[styles.empty, { color: colors.mutedForeground }]}>{search ? 'Sin coincidencias' : emptyLabel}</Text>}
            renderItem={({ item }) => {
              const checked = item.value === value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  onPress={() => { onSelect(item); onClose(); }}
                  style={[styles.option, { borderTopColor: colors.border }]}
                >
                  <Text style={[styles.label, { color: checked ? colors.primary : colors.foreground }]}>{item.label}</Text>
                  {checked ? <Ionicons name="checkmark" size={19} color={colors.primary} /> : null}
                </Pressable>
              );
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.42)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  sheet: { width: '100%', maxWidth: 470, maxHeight: '90%', borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  heading: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 6, paddingVertical: 5 },
  title: { flex: 1, fontSize: 17, fontFamily: 'Inter_700Bold' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: { marginHorizontal: 16, marginBottom: 12, minHeight: 44, paddingHorizontal: 10, borderWidth: 1, borderRadius: 8, fontSize: 14 },
  list: { flexGrow: 0 },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8, paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth },
  label: { flex: 1, fontSize: 14, fontFamily: 'Inter_500Medium' },
  empty: { padding: 16, fontSize: 14 },
});
