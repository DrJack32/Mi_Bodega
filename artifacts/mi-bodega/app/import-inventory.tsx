import { Ionicons } from '@expo/vector-icons';
import { getDocumentAsync } from 'expo-document-picker';
import { useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWines } from '@/contexts/WineContext';
import { useColors } from '@/hooks/useColors';
import type { InventoryPreviewRow } from '@/lib/inventoryExcel';
import { EXCEL_MIME } from '@/lib/wineInventory';

const TEMPLATE_NAME = 'mi-bodega-inventario.xlsx';

export default function ImportInventory() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { wines, isLoading, importWines } = useWines();
  const [preview, setPreview] = useState<{ filename: string; rows: InventoryPreviewRow[] }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const working = useRef(false);

  const rows = preview?.rows;
  const eligible = useMemo(() => (rows ?? []).flatMap(row => row.data ? [row.data] : []), [rows]);
  const bottleCount = eligible.reduce((total, wine) => total + (wine.inventory?.quantity ?? 0), 0);
  const skippedCount = (rows?.length ?? 0) - eligible.length;

  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'No se pudo completar la operación.', error: true });
    } finally {
      setBusy(false);
      working.current = false;
    }
  }

  const select = () => run(async () => {
    const result = await getDocumentAsync({
      type: Platform.OS === 'web' ? '.xlsx' : [EXCEL_MIME, 'application/octet-stream'],
      copyToCacheDirectory: true, base64: false,
    });
    if (result.canceled) return;
    setPreview(undefined);
    const asset = result.assets[0];
    if (!asset || !/\.xlsx$/i.test(asset.name)) throw new Error('Selecciona un archivo .xlsx.');
    const { readInventoryWorkbook, MAX_EXCEL_BYTES } = await import('@/lib/inventoryExcel');
    let bytes: ArrayBuffer;
    if (Platform.OS === 'web' && asset.file) {
      try {
        if (asset.file.size > MAX_EXCEL_BYTES) throw new Error('El archivo supera el límite de 5 MB.');
        bytes = await asset.file.arrayBuffer();
      } finally {
        URL.revokeObjectURL(asset.uri);
      }
    } else {
      const { File } = await import('expo-file-system');
      const file = new File(asset.uri);
      try {
        if (file.size > MAX_EXCEL_BYTES) throw new Error('El archivo supera el límite de 5 MB.');
        bytes = await file.arrayBuffer();
      } finally {
        try { file.delete(); } catch { /* The cached copy may already be gone. */ }
      }
    }
    const entries = await readInventoryWorkbook(bytes, wines);
    setPreview({ filename: asset.name, rows: entries });
  });

  const download = () => run(async () => {
    const { makeInventoryTemplate } = await import('@/lib/inventoryExcel');
    const bytes = await makeInventoryTemplate();
    if (Platform.OS === 'web') {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: EXCEL_MIME }));
      const link = document.createElement('a');
      link.href = url;
      link.download = TEMPLATE_NAME;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else {
      const [{ File, Paths }, sharing] = await Promise.all([import('expo-file-system'), import('expo-sharing')]);
      const file = new File(Paths.cache, TEMPLATE_NAME);
      file.create({ overwrite: true });
      file.write(bytes);
      await sharing.shareAsync(file.uri, { mimeType: EXCEL_MIME, dialogTitle: 'Guardar plantilla de Mi Bodega' });
    }
  });

  const confirm = () => run(async () => {
    const count = await importWines(eligible);
    setPreview(undefined);
    setMessage({ text: `${count} ${count === 1 ? 'lote incorporado' : 'lotes incorporados'} al inventario.` });
  });

  const button = (label: string, icon: React.ComponentProps<typeof Ionicons>['name'], onPress: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={busy || isLoading}
      onPress={onPress}
      style={[styles.button, { borderColor: colors.primary, backgroundColor: primary ? colors.primary : colors.background, opacity: busy || isLoading ? 0.55 : 1 }]}
    >
      <Ionicons name={icon} size={19} color={primary ? '#FFF' : colors.primary} />
      <Text style={[styles.buttonText, { color: primary ? '#FFF' : colors.primary }]}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.background, paddingTop: Platform.OS === 'web' ? 16 : insets.top }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={() => router.canGoBack() ? router.back() : router.replace('/data')} style={styles.back}>
          <Ionicons name="arrow-back" size={23} color={colors.primary} />
        </Pressable>
        <Text style={[styles.title, { color: colors.primary }]}>Inventario Excel</Text>
      </View>
      <FlatList
        data={rows ?? []}
        keyExtractor={row => String(row.line)}
        contentContainerStyle={styles.content}
        ListHeaderComponent={(
          <View style={styles.actions}>
            {button('Seleccionar Excel', 'folder-open-outline', select, true)}
            {button('Descargar plantilla', 'download-outline', download)}
            {busy ? <ActivityIndicator color={colors.primary} /> : null}
            {message ? <Text accessibilityLiveRegion="polite" style={[styles.body, { color: message.error ? colors.destructive : colors.foreground }]}>{message.text}</Text> : null}
            {preview ? (
              <View style={styles.summary}>
                <Text style={[styles.fileTitle, { color: colors.foreground }]}>{preview.filename}</Text>
                <Text style={[styles.body, { color: colors.mutedForeground }]}>
                  {rows?.length ? [
                    `${eligible.length} ${eligible.length === 1 ? 'lote listo' : 'lotes listos'}`,
                    `${bottleCount} ${bottleCount === 1 ? 'botella' : 'botellas'}`,
                    `${skippedCount} ${skippedCount === 1 ? 'fila omitida' : 'filas omitidas'}`,
                  ].join(' · ') : 'El Excel no contiene filas de inventario.'}
                </Text>
              </View>
            ) : null}
          </View>
        )}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderTopColor: colors.border }]}>
            <View style={styles.rowTitle}>
              <Ionicons name={item.data ? 'checkmark-circle-outline' : 'alert-circle-outline'} size={18} color={item.data ? colors.primary : colors.destructive} />
              <Text style={[styles.fileTitle, { color: colors.foreground, flex: 1 }]}>Fila {item.line} · {item.name || 'Sin nombre'}</Text>
            </View>
            {item.data?.inventory ? (
              <Text style={[styles.body, { color: colors.mutedForeground }]}>
                {[item.data.winery, item.data.vintage, item.data.volume, item.data.inventory.storage, `${item.data.inventory.quantity} bot.`].filter(Boolean).join(' · ')}
              </Text>
            ) : item.issues.map((issue, index) => <Text key={index} style={[styles.body, { color: colors.destructive }]}>{issue}</Text>)}
          </View>
        )}
      />
      {eligible.length > 0 ? (
        <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 14) }]}>
          {button(`Importar ${bottleCount} ${bottleCount === 1 ? 'botella' : 'botellas'}`, 'checkmark-outline', confirm, true)}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, gap: 8, borderBottomWidth: 1 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 22, fontFamily: 'Inter_700Bold' },
  content: { padding: 16, width: '100%', maxWidth: 720, alignSelf: 'center' },
  actions: { gap: 10, paddingBottom: 14 },
  button: { minHeight: 46, borderWidth: 1, borderRadius: 8, paddingVertical: 9, paddingHorizontal: 12, gap: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonText: { flexShrink: 1, textAlign: 'center', fontSize: 14, fontFamily: 'Inter_700Bold' },
  row: { borderTopWidth: 1, paddingVertical: 12, gap: 5 },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  body: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
  fileTitle: { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_600SemiBold' },
  summary: { paddingTop: 8, gap: 4 },
  footer: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
});
