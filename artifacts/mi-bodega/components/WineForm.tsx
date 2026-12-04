import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { CoverEditor } from "@/components/CoverEditor";
import { ChoiceSheet } from "@/components/ChoiceSheet";
import { FramedWinePhoto } from "@/components/FramedWinePhoto";
import { PhotoViewer } from "@/components/PhotoViewer";
import {
  InitialWineEntry,
  WineFormData,
  WineType,
  useWines,
} from "@/contexts/WineContext";
import { callOCR, callOCRForPhotos } from "@/lib/ocr";
import { normalizeBarcode } from "@/lib/wineLookup";
import { denominationChoices, denominationKey, formatDenomination } from "@/lib/wineCatalog";

const WINE_TYPES: { value: WineType; label: string; color: string }[] = [
  { value: "tinto", label: "Tinto", color: "#7B2D3E" },
  { value: "blanco", label: "Blanco", color: "#C4974A" },
  { value: "rosado", label: "Rosado", color: "#D4788A" },
  { value: "espumoso", label: "Espumoso", color: "#5B8C9E" },
  { value: "generoso", label: "Generoso", color: "#8B6914" },
  { value: "dulce", label: "Dulce", color: "#9B4FAB" },
  { value: "orange", label: "Orange", color: "#C86E2A" },
  { value: "otro", label: "Otro", color: "#6B7280" },
];

const AGING_PRESETS = [
  "Joven / Sin crianza",
  "Roble",
  "Crianza",
  "Reserva",
  "Gran Reserva",
  "Sobre lías",
  "Crianza biológica",
  "Crianza oxidativa",
  "Criaderas y solera",
];

const EMPTY_FORM: WineFormData = {
  photos: [],
  name: "",
  winery: "",
  vintage: "",
  type: "tinto",
  country: "",
  region: "",
  denomination: "",
  grapes: "",
  agingCategory: "",
  agingMonths: "",
  alcohol: "",
  volume: "750ml",
  barcode: "",
  dataSource: "",
  dataSourceUrl: "",
  dataFetchedAt: "",
  coverZoom: 1,
  coverOffsetX: 0,
  coverOffsetY: 0,
  date: "",
  location: "",
  price: "",
  rating: 0,
  wouldRepeat: null,
  notes: "",
  isFavorite: false,
  ocrUsed: false,
};

interface WineFormProps {
  initialValues?: Partial<WineFormData>;
  isEditing?: boolean;
  storageLocations?: string[];
  onSave: (data: WineFormData, entry?: InitialWineEntry) => Promise<void>;
  onCancel: () => void;
}

function SectionHeader({ title }: { title: string }) {
  const colors = useColors();
  return (
    <View style={[styles.sectionHeader, { borderLeftColor: colors.primary }]}>
      <Text style={[styles.sectionTitle, { color: colors.primary }]}>
        {title}
      </Text>
    </View>
  );
}

function FieldLabel({
  label,
  optional,
}: {
  label: string;
  optional?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={styles.fieldLabelRow}>
      <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
      {optional && (
        <Text style={[styles.optionalTag, { color: colors.mutedForeground }]}>
          opcional
        </Text>
      )}
    </View>
  );
}

export function WineForm({
  initialValues,
  isEditing = false,
  storageLocations = [],
  onSave,
  onCancel,
}: WineFormProps) {
  const colors = useColors();
  const { wines } = useWines();
  const denominations = useMemo(() => denominationChoices(wines), [wines]);
  const [showDenominations, setShowDenominations] = useState(false);
  const [form, setForm] = useState<WineFormData>({
    ...EMPTY_FORM,
    ...initialValues,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isOcrLoading, setIsOcrLoading] = useState(false);
  const [ocrPhotoIndex, setOcrPhotoIndex] = useState<number | null>(null);
  const [entryMode, setEntryMode] = useState<"tasted" | "cellar" | null>(
    isEditing ? "tasted" : null,
  );
  const [cellarLocation, setCellarLocation] = useState("");
  const [cellarQuantity, setCellarQuantity] = useState("1");
  const [cellarPrice, setCellarPrice] = useState("");
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [coverEditorOpen, setCoverEditorOpen] = useState(false);

  useEffect(() => {
    setForm({ ...EMPTY_FORM, ...initialValues });
    setEntryMode(isEditing ? "tasted" : null);
    setCellarLocation("");
    setCellarQuantity("1");
    setCellarPrice("");
  }, [initialValues, isEditing]);

  function set<K extends keyof WineFormData>(key: K, value: WineFormData[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const addPhoto = async (fromCamera: boolean) => {
    try {
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.85,
        allowsEditing: false,
        exif: false,
      };
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(opts)
        : await ImagePicker.launchImageLibraryAsync(opts);

      if (!result.canceled && result.assets[0]) {
        const { uri } = result.assets[0];
        setForm((prev) => ({ ...prev, photos: [...prev.photos, uri] }));
      }
    } catch {
      Alert.alert("Error", "No se pudo acceder a la cámara o galería.");
    }
  };

  const handleAddPhoto = () => {
    if (Platform.OS === "web") {
      addPhoto(false);
      return;
    }
    Alert.alert("Añadir foto", "Elige una opción", [
      { text: "Cámara", onPress: () => addPhoto(true) },
      { text: "Galería", onPress: () => addPhoto(false) },
      { text: "Cancelar", style: "cancel" },
    ]);
  };

  const runOCROnPhoto = async (uri: string, index: number) => {
    if (Platform.OS !== "android") {
      Alert.alert(
        "OCR disponible en Android",
        "La lectura local de etiquetas esta disponible en la APK de Android.",
      );
      return;
    }

    setIsOcrLoading(true);
    setOcrPhotoIndex(index);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const fields = await callOCR(uri);
      const hasData = Object.keys(fields).length > 0;
      setForm((prev) => {
        const safeFields = Object.fromEntries(
          Object.entries(fields).filter(([key]) => {
            if (isEditing) return !prev[key as keyof WineFormData];
            if (key === "type") return prev.type === EMPTY_FORM.type;
            if (key === "volume") return prev.volume === EMPTY_FORM.volume;
            return !prev[key as keyof WineFormData];
          }),
        );
        return { ...prev, ...safeFields, ocrUsed: prev.ocrUsed || hasData };
      });
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (!hasData) {
        Alert.alert(
          "Poco texto detectado",
          "No se pudo extraer información de esta foto. Prueba con una foto más nítida de la etiqueta frontal del vino.",
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      Alert.alert(
        "Error al extraer información",
        `${msg}\n\nPrueba con una foto frontal, bien iluminada y enfocada.`,
      );
    } finally {
      setIsOcrLoading(false);
      setOcrPhotoIndex(null);
    }
  };

  const removePhoto = (index: number) => {
    setForm((prev) => ({
      ...prev,
      photos: prev.photos.filter((_, i) => i !== index),
      ...(index === 0
        ? { coverZoom: 1, coverOffsetX: 0, coverOffsetY: 0 }
        : {}),
    }));
  };

  const makeCover = (index: number) => {
    if (index <= 0 || index >= form.photos.length) return;
    setForm((prev) => ({
      ...prev,
      photos: [
        prev.photos[index],
        ...prev.photos.filter((_, photoIndex) => photoIndex !== index),
      ],
      coverZoom: 1,
      coverOffsetX: 0,
      coverOffsetY: 0,
    }));
    setViewerIndex(0);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const runOCRForAllPhotos = async () => {
    if (Platform.OS !== "android" || form.photos.length === 0) return;
    setIsOcrLoading(true);
    setOcrPhotoIndex(null);
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const fields = await callOCRForPhotos(form.photos);
      const hasData = Object.keys(fields).length > 0;
      setForm((prev) => ({
        ...prev,
        ...fields,
        photos: prev.photos,
        ocrUsed: prev.ocrUsed || hasData,
      }));
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        hasData ? "Etiquetas combinadas" : "Poco texto detectado",
        hasData
          ? "He cruzado el texto de todas las fotos. Revisa los campos antes de guardar."
          : "No se pudo extraer información de las fotografías.",
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "No se pudieron analizar las fotografías.";
      Alert.alert("Error al extraer información", message);
    } finally {
      setIsOcrLoading(false);
      setOcrPhotoIndex(null);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim() && !form.winery.trim()) {
      Alert.alert(
        "Campos requeridos",
        "Por favor añade al menos el nombre del vino o la bodega.",
      );
      return;
    }
    const denomination = denominationChoices([...wines, form]).find(choice => choice.value === denominationKey(form.denomination));
    let formToSave = { ...form, denomination: denomination?.label ?? formatDenomination(form.denomination) };
    if (form.barcode.trim()) {
      try {
        formToSave = { ...formToSave, barcode: normalizeBarcode(form.barcode) };
      } catch (error) {
        Alert.alert(
          "Código de barras no válido",
          error instanceof Error ? error.message : "Revisa el código.",
        );
        return;
      }
    }
    if (!isEditing && !entryMode) {
      Alert.alert(
        "Elige el destino",
        "Indica si esta botella se ha consumido o si quieres guardarla en tu bodega.",
      );
      return;
    }
    const quantity = Number.parseInt(cellarQuantity, 10);
    if (!isEditing && entryMode === "cellar" && !cellarLocation.trim()) {
      Alert.alert(
        "Falta la ubicación",
        "Indica dónde vas a guardar las botellas.",
      );
      return;
    }
    if (
      !isEditing &&
      entryMode === "cellar" &&
      (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10_000)
    ) {
      Alert.alert("Cantidad no válida", "Introduce entre 1 y 10.000 botellas.");
      return;
    }
    try {
      setIsSaving(true);
      const entry: InitialWineEntry | undefined = isEditing
        ? undefined
        : entryMode === "cellar"
          ? {
              kind: "cellar",
              location: cellarLocation.trim(),
              quantity,
              price: cellarPrice.trim(),
            }
          : { kind: "tasted" };
      await onSave(formToSave, entry);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "No se pudieron guardar los cambios.";
      Alert.alert(
        "No se pudo guardar",
        `${message}\n\nEl formulario sigue abierto para que puedas intentarlo de nuevo.`,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const inputStyle = [
    styles.input,
    {
      backgroundColor: colors.card,
      borderColor: colors.border,
      color: colors.foreground,
      borderRadius: colors.radius / 1.5,
    },
  ];
  const textAreaStyle = [
    styles.textArea,
    {
      backgroundColor: colors.card,
      borderColor: colors.border,
      color: colors.foreground,
      borderRadius: colors.radius / 1.5,
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={onCancel} style={styles.headerBtn}>
          <Text style={[styles.cancelText, { color: colors.mutedForeground }]}>
            Cancelar
          </Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>
          {isEditing ? "Editar vino" : "Nuevo vino"}
        </Text>
        <Pressable
          onPress={handleSave}
          disabled={isSaving || isOcrLoading}
          style={[
            styles.saveBtn,
            {
              backgroundColor: colors.primary,
              borderRadius: colors.radius / 1.5,
              opacity: isSaving || isOcrLoading ? 0.5 : 1,
            },
          ]}
        >
          {isSaving ? (
            <ActivityIndicator size="small" color="#FFF" />
          ) : (
            <Text style={styles.saveText}>Guardar</Text>
          )}
        </Pressable>
      </View>

      {/* OCR in-progress banner */}
      {isOcrLoading && (
        <View
          style={[styles.ocrProgressBar, { backgroundColor: colors.primary }]}
        >
          <ActivityIndicator size="small" color="#FFF" />
          <Text style={styles.ocrProgressText}>
            Analizando etiqueta con OCR…
          </Text>
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Success banner after OCR */}
        {form.ocrUsed && (
          <View
            style={[
              styles.ocrSuccessBanner,
              { borderRadius: colors.radius / 1.5 },
            ]}
          >
            <Ionicons name="checkmark-circle" size={20} color="#27AE60" />
            <Text style={styles.ocrSuccessText}>
              ¡Información extraída! Revisa y completa los campos.
            </Text>
          </View>
        )}

        {form.dataSource && (
          <View
            style={[
              styles.lookupSuccessBanner,
              { borderRadius: colors.radius / 1.5 },
            ]}
          >
            <Ionicons name="cloud-done-outline" size={20} color="#245D96" />
            <Text style={styles.lookupSuccessText}>
              Datos encontrados en {form.dataSource}. Revísalos: la añada y la
              crianza pueden cambiar entre botellas y deben comprobarse en la etiqueta.
            </Text>
          </View>
        )}

        {/* ── FOTO ─────────────────────────────── */}
        <SectionHeader title="Foto de la etiqueta" />

        {/* Add photo button */}
        <Pressable
          onPress={handleAddPhoto}
          style={[
            styles.addPhotoRow,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              borderRadius: colors.radius,
            },
          ]}
        >
          <View
            style={[
              styles.addPhotoIconBox,
              { backgroundColor: colors.secondary },
            ]}
          >
            <Ionicons name="camera" size={22} color={colors.primary} />
          </View>
          <Text style={[styles.addPhotoLabel, { color: colors.foreground }]}>
            Añadir foto de la etiqueta
          </Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={colors.mutedForeground}
          />
        </Pressable>

        {/* Photos list with OCR buttons */}
        {form.photos.length > 0 && (
          <View style={styles.photosGrid}>
            {Platform.OS === "android" && form.photos.length > 1 && (
              <Pressable
                onPress={runOCRForAllPhotos}
                disabled={isOcrLoading}
                style={[
                  styles.analyzeAllButton,
                  {
                    borderColor: colors.primary,
                    borderRadius: colors.radius / 1.5,
                    opacity: isOcrLoading ? 0.55 : 1,
                  },
                ]}
              >
                {isOcrLoading && ocrPhotoIndex === null ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
                )}
                <Text style={[styles.analyzeAllText, { color: colors.primary }]}>
                  Analizar juntas todas las fotos
                </Text>
              </Pressable>
            )}
            {form.photos.map((uri, i) => {
              const canRunOcr = Platform.OS === "android";
              const isThisLoading = isOcrLoading && ocrPhotoIndex === i;
              return (
                <View
                  key={uri + i}
                  style={[
                    styles.photoCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      borderRadius: colors.radius,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => {
                      setViewerIndex(i);
                      setViewerOpen(true);
                    }}
                    style={styles.photoImage}
                    accessibilityRole="button"
                    accessibilityLabel={`Ver y ampliar foto ${i + 1}`}
                  >
                    {i === 0 ? (
                      <FramedWinePhoto
                        uri={uri}
                        framing={{
                          zoom: form.coverZoom,
                          offsetX: form.coverOffsetX,
                          offsetY: form.coverOffsetY,
                        }}
                        style={StyleSheet.absoluteFill}
                      />
                    ) : (
                      <Image
                        source={{ uri }}
                        style={StyleSheet.absoluteFill}
                        contentFit="contain"
                      />
                    )}
                    <View style={styles.expandPhotoBadge}>
                      <Ionicons name="expand-outline" size={16} color="#FFF" />
                    </View>
                  </Pressable>

                  <View
                    style={[
                      styles.coverBadge,
                      { backgroundColor: i === 0 ? colors.primary : "rgba(0,0,0,0.58)" },
                    ]}
                  >
                    <Ionicons
                      name={i === 0 ? "star" : "image-outline"}
                      size={13}
                      color="#FFF"
                    />
                    <Text style={styles.coverBadgeText}>
                      {i === 0 ? "Portada" : `Foto ${i + 1}`}
                    </Text>
                  </View>

                  <View style={styles.photoCardActions}>
                    {/* OCR extraction button — main CTA */}
                    {canRunOcr && (
                      <Pressable
                        onPress={() => runOCROnPhoto(uri, i)}
                        disabled={isOcrLoading}
                        style={[
                          styles.extractBtn,
                          {
                            backgroundColor: isOcrLoading
                              ? colors.muted
                              : colors.primary,
                            borderRadius: 8,
                            opacity: isOcrLoading ? 0.6 : 1,
                          },
                        ]}
                      >
                        {isThisLoading ? (
                          <ActivityIndicator size="small" color="#FFF" />
                        ) : (
                          <Ionicons
                            name="scan-outline"
                            size={16}
                            color="#FFF"
                          />
                        )}
                        <Text style={styles.extractBtnText}>
                          {isThisLoading
                            ? "Analizando…"
                            : "Extraer información"}
                        </Text>
                      </Pressable>
                    )}

                    {i > 0 && (
                      <Pressable
                        onPress={() => makeCover(i)}
                        style={[
                          styles.makeCoverBtn,
                          { borderColor: colors.primary },
                        ]}
                      >
                        <Ionicons name="star-outline" size={14} color={colors.primary} />
                        <Text style={[styles.makeCoverText, { color: colors.primary }]}>Portada</Text>
                      </Pressable>
                    )}

                    {i === 0 && (
                      <Pressable
                        onPress={() => setCoverEditorOpen(true)}
                        style={[styles.makeCoverBtn, { borderColor: colors.primary }]}
                      >
                        <Ionicons name="crop-outline" size={15} color={colors.primary} />
                        <Text style={[styles.makeCoverText, { color: colors.primary }]}>Encuadrar</Text>
                      </Pressable>
                    )}

                    <Pressable
                      onPress={() => removePhoto(i)}
                      style={[
                        styles.removeBtn,
                        { backgroundColor: colors.destructive },
                      ]}
                    >
                      <Ionicons name="trash-outline" size={14} color="#FFF" />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {/* ── DATOS DEL VINO ────────────────────── */}
        <SectionHeader title="Datos del vino" />

        <FieldLabel label="Nombre del vino" />
        <TextInput
          style={inputStyle}
          value={form.name}
          onChangeText={(v) => set("name", v)}
          placeholder="Ej: Vega Sicilia Único"
          placeholderTextColor={colors.mutedForeground}
        />

        <FieldLabel label="Bodega" />
        <TextInput
          style={inputStyle}
          value={form.winery}
          onChangeText={(v) => set("winery", v)}
          placeholder="Ej: Bodegas Vega Sicilia"
          placeholderTextColor={colors.mutedForeground}
        />

        <FieldLabel label="Código de barras" optional />
        <TextInput
          style={inputStyle}
          value={form.barcode}
          onChangeText={(v) => set("barcode", v.replace(/\D/g, ""))}
          placeholder="EAN / UPC"
          placeholderTextColor={colors.mutedForeground}
          keyboardType="number-pad"
          maxLength={14}
        />

        <View style={styles.row}>
          <View style={styles.half}>
            <FieldLabel label="Añada" optional />
            <TextInput
              style={inputStyle}
              value={form.vintage}
              onChangeText={(v) => set("vintage", v)}
              placeholder="2019"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="number-pad"
              maxLength={4}
            />
          </View>
          <View style={styles.half}>
            <FieldLabel label="Graduación" optional />
            <TextInput
              style={inputStyle}
              value={form.alcohol}
              onChangeText={(v) => set("alcohol", v)}
              placeholder="13.5%"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="decimal-pad"
            />
          </View>
        </View>

        <FieldLabel label="Tipo de vino" />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
        >
          {WINE_TYPES.map(({ value, label, color }) => (
            <Pressable
              key={value}
              onPress={() => set("type", value)}
              style={[
                styles.typeChip,
                {
                  backgroundColor:
                    form.type === value ? color : colors.secondary,
                  borderRadius: 20,
                  borderColor: form.type === value ? color : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.typeChipText,
                  {
                    color:
                      form.type === value ? "#FFF" : colors.mutedForeground,
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.row}>
          <View style={styles.half}>
            <FieldLabel label="País" optional />
            <TextInput
              style={inputStyle}
              value={form.country}
              onChangeText={(v) => set("country", v)}
              placeholder="España"
              placeholderTextColor={colors.mutedForeground}
            />
          </View>
          <View style={styles.half}>
            <FieldLabel label="Región" optional />
            <TextInput
              style={inputStyle}
              value={form.region}
              onChangeText={(v) => set("region", v)}
              placeholder="La Rioja"
              placeholderTextColor={colors.mutedForeground}
            />
          </View>
        </View>

        <FieldLabel label="Denominación de origen" optional />
        <View style={styles.denominationRow}>
          <TextInput style={[inputStyle, styles.denominationInput]} value={form.denomination}
            onChangeText={value => set("denomination", value)} accessibilityLabel="Denominación de origen"
            placeholder="DOCa Rioja" placeholderTextColor={colors.mutedForeground} />
          {denominations.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Elegir denominación guardada"
            onPress={() => setShowDenominations(true)} style={[styles.denominationButton, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <Ionicons name="list-outline" size={21} color={colors.primary} />
          </Pressable> : null}
        </View>
        {showDenominations ? <ChoiceSheet title="Denominaciones guardadas" options={denominations} value={denominationKey(form.denomination)}
          searchPlaceholder="Buscar denominación" onClose={() => setShowDenominations(false)} onSelect={option => set("denomination", option.label)} /> : null}

        <FieldLabel label="Variedades de uva" optional />
        <TextInput
          style={inputStyle}
          value={form.grapes}
          onChangeText={(v) => set("grapes", v)}
          placeholder="Tempranillo, Garnacha..."
          placeholderTextColor={colors.mutedForeground}
        />

        <FieldLabel label="Categoría o tipo de crianza" optional />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.agingPresets}
        >
          {AGING_PRESETS.map((preset) => {
            const selected = form.agingCategory === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => set("agingCategory", selected ? "" : preset)}
                style={[
                  styles.agingChip,
                  {
                    backgroundColor: selected ? colors.primary : colors.secondary,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.agingChipText, { color: selected ? "#FFF" : colors.foreground }]}>
                  {preset}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <TextInput
          style={inputStyle}
          value={form.agingCategory}
          onChangeText={(value) => set("agingCategory", value)}
          placeholder="Elige una opción o escribe otra denominación"
          placeholderTextColor={colors.mutedForeground}
        />

        <FieldLabel label="Tiempo de crianza en meses" optional />
        <TextInput
          style={inputStyle}
          value={form.agingMonths}
          onChangeText={(value) => set("agingMonths", value.replace(/[^0-9]/g, "").slice(0, 3))}
          placeholder="Ej: 12, 18, 24..."
          placeholderTextColor={colors.mutedForeground}
          keyboardType="number-pad"
        />
        <Text style={[styles.agingHelp, { color: colors.mutedForeground }]}>
          La categoría legal depende de cada denominación; puedes escribir cualquier término que figure en la etiqueta.
        </Text>

        {!isEditing && (
          <>
            <SectionHeader title="¿Qué vas a hacer con esta botella?" />
            <View style={styles.destinationRow}>
              <Pressable
                onPress={() => setEntryMode("tasted")}
                style={[
                  styles.destinationCard,
                  {
                    backgroundColor:
                      entryMode === "tasted" ? colors.secondary : colors.card,
                    borderColor:
                      entryMode === "tasted" ? colors.primary : colors.border,
                    borderRadius: colors.radius,
                  },
                ]}
              >
                <Ionicons
                  name="wine-outline"
                  size={26}
                  color={colors.primary}
                />
                <Text
                  style={[
                    styles.destinationTitle,
                    { color: colors.foreground },
                  ]}
                >
                  Consumir o ya consumida
                </Text>
                <Text
                  style={[
                    styles.destinationText,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Registrar una cata ahora, también con una fecha anterior.
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEntryMode("cellar")}
                style={[
                  styles.destinationCard,
                  {
                    backgroundColor:
                      entryMode === "cellar" ? colors.secondary : colors.card,
                    borderColor:
                      entryMode === "cellar" ? colors.primary : colors.border,
                    borderRadius: colors.radius,
                  },
                ]}
              >
                <Ionicons
                  name="archive-outline"
                  size={26}
                  color={colors.primary}
                />
                <Text
                  style={[
                    styles.destinationTitle,
                    { color: colors.foreground },
                  ]}
                >
                  Guardar en bodega
                </Text>
                <Text
                  style={[
                    styles.destinationText,
                    { color: colors.mutedForeground },
                  ]}
                >
                  Anotar cuántas tienes y dónde están guardadas.
                </Text>
              </Pressable>
            </View>
          </>
        )}

        {!isEditing && entryMode === "cellar" && (
          <>
            <FieldLabel label="Ubicación en la bodega" />
            <TextInput
              style={inputStyle}
              value={cellarLocation}
              onChangeText={setCellarLocation}
              placeholder="Botellero principal, nevera de vinos..."
              placeholderTextColor={colors.mutedForeground}
            />
            {storageLocations.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.suggestionRow}
              >
                {storageLocations.map((location) => (
                  <Pressable
                    key={location}
                    onPress={() => setCellarLocation(location)}
                    style={[
                      styles.suggestionChip,
                      {
                        backgroundColor:
                          cellarLocation === location
                            ? colors.primary
                            : colors.secondary,
                        borderRadius: 18,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.suggestionText,
                        {
                          color:
                            cellarLocation === location
                              ? "#FFF"
                              : colors.foreground,
                        },
                      ]}
                    >
                      {location}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            <View style={styles.row}>
              <View style={styles.half}>
                <FieldLabel label="Cantidad" />
                <View
                  style={[
                    styles.quantityRow,
                    {
                      borderColor: colors.border,
                      borderRadius: colors.radius / 1.5,
                      backgroundColor: colors.card,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      setCellarQuantity(
                        String(Math.max(1, (Number(cellarQuantity) || 1) - 1)),
                      )
                    }
                    style={styles.quantityButton}
                  >
                    <Ionicons name="remove" size={20} color={colors.primary} />
                  </Pressable>
                  <TextInput
                    style={[styles.quantityInput, { color: colors.foreground }]}
                    value={cellarQuantity}
                    onChangeText={setCellarQuantity}
                    keyboardType="number-pad"
                    selectTextOnFocus
                  />
                  <Pressable
                    onPress={() =>
                      setCellarQuantity(
                        String((Number(cellarQuantity) || 0) + 1),
                      )
                    }
                    style={styles.quantityButton}
                  >
                    <Ionicons name="add" size={20} color={colors.primary} />
                  </Pressable>
                </View>
              </View>
              <View style={styles.half}>
                <FieldLabel label="Precio por botella (€)" optional />
                <TextInput
                  style={inputStyle}
                  value={cellarPrice}
                  onChangeText={setCellarPrice}
                  placeholder="12,50"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
          </>
        )}

        {(isEditing || entryMode === "tasted") && (
          <>
            {/* ── MI CATA ───────────────────────────── */}
            <SectionHeader title={isEditing ? "Última cata" : "Mi cata"} />

            <View style={styles.row}>
              <View style={styles.half}>
                <FieldLabel label="Fecha" optional />
                <TextInput
                  style={inputStyle}
                  value={form.date}
                  onChangeText={(v) => set("date", v)}
                  placeholder="DD/MM/AAAA"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="numbers-and-punctuation"
                />
              </View>
              <View style={styles.half}>
                <FieldLabel label="Precio (€)" optional />
                <TextInput
                  style={inputStyle}
                  value={form.price}
                  onChangeText={(v) => set("price", v)}
                  placeholder="12,50"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>

            <FieldLabel label="Lugar" optional />
            <TextInput
              style={inputStyle}
              value={form.location}
              onChangeText={(v) => set("location", v)}
              placeholder="Restaurante, casa, viaje..."
              placeholderTextColor={colors.mutedForeground}
            />

            <FieldLabel label="Puntuación (1-10)" optional />
            <View style={styles.ratingRow}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <Pressable
                  key={n}
                  onPress={() => {
                    set("rating", form.rating === n ? 0 : n);
                    Haptics.selectionAsync();
                  }}
                  style={[
                    styles.ratingDot,
                    {
                      backgroundColor:
                        form.rating >= n ? colors.primary : colors.secondary,
                      borderRadius: 8,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.ratingDotText,
                      {
                        color:
                          form.rating >= n ? "#FFF" : colors.mutedForeground,
                      },
                    ]}
                  >
                    {n}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.toggleRow, { borderColor: colors.border }]}>
              <Text style={[styles.toggleLabel, { color: colors.foreground }]}>
                ¿Lo repetiría?
              </Text>
              <View style={styles.toggleOptions}>
                <Pressable
                  onPress={() =>
                    set("wouldRepeat", form.wouldRepeat === true ? null : true)
                  }
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor:
                        form.wouldRepeat === true
                          ? "#27AE60"
                          : colors.secondary,
                      borderRadius: colors.radius / 2,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleBtnText,
                      {
                        color:
                          form.wouldRepeat === true
                            ? "#FFF"
                            : colors.mutedForeground,
                      },
                    ]}
                  >
                    Sí
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    set(
                      "wouldRepeat",
                      form.wouldRepeat === false ? null : false,
                    )
                  }
                  style={[
                    styles.toggleBtn,
                    {
                      backgroundColor:
                        form.wouldRepeat === false
                          ? colors.destructive
                          : colors.secondary,
                      borderRadius: colors.radius / 2,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.toggleBtnText,
                      {
                        color:
                          form.wouldRepeat === false
                            ? "#FFF"
                            : colors.mutedForeground,
                      },
                    ]}
                  >
                    No
                  </Text>
                </Pressable>
              </View>
            </View>

            <FieldLabel label="Notas personales" optional />
            <TextInput
              style={textAreaStyle}
              value={form.notes}
              onChangeText={(v) => set("notes", v)}
              placeholder="Aromas, sabores, maridaje, impresiones..."
              placeholderTextColor={colors.mutedForeground}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
            />
          </>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
      <PhotoViewer
        visible={viewerOpen}
        photos={form.photos}
        index={Math.min(viewerIndex, Math.max(0, form.photos.length - 1))}
        onIndexChange={setViewerIndex}
        onUseAsCover={(index) => {
          if (index > 0) makeCover(index);
          setViewerOpen(false);
          setTimeout(() => setCoverEditorOpen(true), 220);
        }}
        onClose={() => setViewerOpen(false)}
      />
      <CoverEditor
        visible={coverEditorOpen}
        uri={form.photos[0]}
        initial={{
          zoom: form.coverZoom,
          offsetX: form.coverOffsetX,
          offsetY: form.coverOffsetY,
        }}
        onSave={(framing) =>
          setForm((prev) => ({
            ...prev,
            coverZoom: framing.zoom,
            coverOffsetX: framing.offsetX,
            coverOffsetY: framing.offsetY,
          }))
        }
        onClose={() => setCoverEditorOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  denominationRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  denominationInput: { flex: 1, minWidth: 0 },
  denominationButton: { width: 44, minHeight: 44, borderWidth: 1, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerBtn: { minWidth: 70 },
  headerTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  cancelText: { fontSize: 15, fontFamily: "Inter_400Regular" },
  saveBtn: { paddingHorizontal: 16, paddingVertical: 8 },
  saveText: { color: "#FFF", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  ocrProgressBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ocrProgressText: {
    color: "#FFF",
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 10 },
  destinationRow: { flexDirection: "row", gap: 10 },
  destinationCard: {
    flex: 1,
    minHeight: 142,
    borderWidth: 1.5,
    padding: 13,
    gap: 7,
  },
  destinationTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontFamily: "Inter_700Bold",
  },
  destinationText: {
    fontSize: 12,
    lineHeight: 17,
    fontFamily: "Inter_400Regular",
  },
  suggestionRow: { gap: 8, paddingBottom: 4 },
  suggestionChip: { paddingHorizontal: 12, paddingVertical: 7 },
  suggestionText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  quantityRow: {
    minHeight: 46,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  quantityButton: {
    width: 38,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  quantityInput: {
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    paddingVertical: 8,
  },
  ocrSuccessBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    backgroundColor: "#EAF6EC",
    borderWidth: 1,
    borderColor: "#A8D5B5",
  },
  ocrSuccessText: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "#1D7A3A",
    lineHeight: 18,
  },
  lookupSuccessBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    backgroundColor: "#EAF2FA",
    borderWidth: 1,
    borderColor: "#AFC9E2",
  },
  lookupSuccessText: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "#245D96",
    lineHeight: 18,
  },
  sectionHeader: {
    borderLeftWidth: 3,
    paddingLeft: 10,
    marginTop: 8,
    marginBottom: 2,
  },
  sectionTitle: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  fieldLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  fieldLabel: { fontSize: 13, fontFamily: "Inter_500Medium" },
  optionalTag: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    fontStyle: "italic",
  },
  addPhotoRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
    borderWidth: 1,
  },
  addPhotoIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  addPhotoLabel: { flex: 1, fontSize: 15, fontFamily: "Inter_500Medium" },
  photosGrid: { gap: 12 },
  analyzeAllButton: {
    minHeight: 46,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  analyzeAllText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  photoCard: { overflow: "hidden", borderWidth: 1, position: "relative" },
  photoImage: { width: "100%", height: 200 },
  expandPhotoBadge: {
    position: "absolute",
    right: 10,
    bottom: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(0,0,0,0.58)",
    alignItems: "center",
    justifyContent: "center",
  },
  coverBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
  },
  coverBadgeText: { color: "#FFF", fontSize: 11, fontFamily: "Inter_700Bold" },
  photoCardActions: {
    padding: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  extractBtn: {
    flexBasis: "100%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  extractBtnText: { color: "#FFF", fontSize: 14, fontFamily: "Inter_700Bold" },
  makeCoverBtn: {
    flex: 1,
    height: 36,
    borderWidth: 1,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 9,
  },
  makeCoverText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  removeBtn: {
    flexShrink: 0,
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  textArea: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    minHeight: 100,
  },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  typeChip: { paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 },
  typeChipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  agingPresets: { gap: 7, paddingBottom: 3 },
  agingChip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 7 },
  agingChipText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  agingHelp: { fontSize: 11, lineHeight: 16, fontFamily: "Inter_400Regular", marginTop: -3 },
  ratingRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  ratingDot: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingDotText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  toggleLabel: { fontSize: 15, fontFamily: "Inter_500Medium" },
  toggleOptions: { flexDirection: "row", gap: 8 },
  toggleBtn: { paddingHorizontal: 20, paddingVertical: 8 },
  toggleBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
