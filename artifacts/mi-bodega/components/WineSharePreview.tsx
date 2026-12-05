import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import type { getWineShareCard } from '@/lib/wineShare';

const IMAGE_WIDTH = 1080;
const ON_WEB = Platform.OS === 'web';

export function WineSharePreview({ card, onClose }: {
  card: ReturnType<typeof getWineShareCard>;
  onClose: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const viewRef = useRef<View>(null);
  const layout = useRef({ width: 0, height: 0 });
  const [photo, setPhoto] = useState<'loading' | 'ready' | 'failed'>(card.photo ? 'loading' : 'ready');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const disabled = busy || photo === 'loading';
  const close = () => { if (!busyRef.current) onClose(); };

  async function share() {
    if (busyRef.current || photo === 'loading' || !viewRef.current || !layout.current.width) return;
    setError('');
    busyRef.current = true;
    setBusy(true);
    try {
      const { width, height: cardHeight } = layout.current;
      if (ON_WEB) {
        const { toBlob } = await import('html-to-image');
        const blob = await toBlob(viewRef.current as unknown as HTMLElement, { pixelRatio: IMAGE_WIDTH / width, skipFonts: true });
        if (!blob?.size) throw new Error('Empty image');
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'mi-bodega-vino.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        const [{ captureRef }, sharing] = await Promise.all([import('react-native-view-shot'), import('expo-sharing')]);
        if (!await sharing.isAvailableAsync()) {
          setError('Compartir no está disponible en este dispositivo.');
          return;
        }
        const uri = await captureRef(viewRef, {
          format: 'png', result: 'tmpfile', width: IMAGE_WIDTH,
          height: Math.round(IMAGE_WIDTH * cardHeight / width),
        });
        await sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Compartir vino' });
      }
    } catch {
      setError('No se pudo preparar la imagen. Puedes volver a intentarlo.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={[styles.overlay, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 10 }]}>
        <Pressable onPress={close} style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no" />
        <View accessibilityViewIsModal style={[styles.sheet, { maxHeight: Math.max(240, height - insets.top - insets.bottom - 20), backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.headerText, { color: colors.foreground }]}>Compartir vino</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar vista previa" disabled={busy} onPress={close} style={styles.close}>
              <Ionicons name="close" size={22} color={colors.foreground} />
            </Pressable>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
            <View
              ref={viewRef}
              collapsable={false}
              testID="wine-share-card"
              onLayout={({ nativeEvent }) => { layout.current = nativeEvent.layout; }}
              style={styles.card}
            >
              <View style={styles.accent} />
              {card.photo && photo !== 'failed' ? (
                <View style={styles.photoFrame}>
                  <Image
                    source={card.photo}
                    contentFit="contain"
                    style={styles.image}
                    accessibilityLabel="Foto principal del vino"
                    transition={0}
                    onDisplay={() => setPhoto('ready')}
                    onError={() => setPhoto('failed')}
                  />
                </View>
              ) : null}
              <View style={styles.details}>
                <Text style={styles.title} numberOfLines={3}>{card.title}</Text>
                {card.winery ? <Text style={styles.winery} numberOfLines={2}>{card.winery}</Text> : null}
                {card.style || card.aging || card.details ? <View style={styles.divider} /> : null}
                {card.style ? <Text style={styles.metadata} numberOfLines={2}>{card.style}</Text> : null}
                {card.aging ? <Text style={styles.metadata} numberOfLines={3}>{card.aging}</Text> : null}
                {card.details ? <Text style={styles.metadata} numberOfLines={3}>{card.details}</Text> : null}
              </View>
            </View>
          </ScrollView>
          <View style={styles.footer}>
            {error || photo === 'failed' ? (
              <Text accessibilityLiveRegion="polite" style={[styles.status, { color: error ? colors.destructive : colors.mutedForeground }]}>
                {error || 'No se pudo cargar la foto. La tarjeta se enviará sin imagen.'}
              </Text>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy }} disabled={disabled} onPress={share}
              style={[styles.action, { backgroundColor: colors.primary, opacity: disabled ? 0.6 : 1 }]}>
              {disabled ? <ActivityIndicator size="small" color="#FFF" /> : <Ionicons name={ON_WEB ? 'download-outline' : 'share-social-outline'} size={19} color="#FFF" />}
              <Text style={styles.actionText}>{busy ? 'Preparando imagen' : photo === 'loading' ? 'Cargando foto' : ON_WEB ? 'Descargar imagen' : 'Compartir imagen'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.52)', justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  sheet: { width: '100%', maxWidth: 402, borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  headerText: { flex: 1, fontSize: 17, fontFamily: 'Inter_700Bold' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0 },
  scrollContent: { paddingHorizontal: 14 },
  card: { width: '100%', backgroundColor: '#FFFDF9' },
  accent: { height: 5, backgroundColor: '#762D41' },
  photoFrame: { width: '100%', aspectRatio: 1.32, backgroundColor: '#EFEAE5', overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  details: { paddingHorizontal: 18, paddingVertical: 17, gap: 5 },
  title: { color: '#3B1623', fontSize: 24, lineHeight: 28, fontWeight: '700' },
  winery: { color: '#48333A', fontSize: 15, lineHeight: 20, fontWeight: '500' },
  divider: { height: 1, backgroundColor: '#D8C1C7', marginVertical: 4 },
  metadata: { color: '#322A2D', fontSize: 14, lineHeight: 19 },
  footer: { padding: 14, gap: 8 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 12, minHeight: 46, borderRadius: 8 },
  actionText: { flexShrink: 1, color: '#FFF', fontSize: 14, fontFamily: 'Inter_700Bold' },
  status: { fontSize: 13, lineHeight: 18 },
});
