import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WineCard } from "@/components/WineCard";
import { ChoiceSheet } from "@/components/ChoiceSheet";
import { catalogText, denominationChoices, denominationKey, tastingDateKeys, tastingMonthChoices } from "@/lib/wineCatalog";
import { Wine, WineType, useWines } from "@/contexts/WineContext";
import { useColors } from "@/hooks/useColors";
import {
  getWineAverageRating,
  getWineStockCount,
  getWineTastedBottleCount,
  normalizePriceNumber,
} from "@/lib/wineData";

const COLLECTION_OPTIONS = [
  { label: "Todo", value: "all" },
  { label: "En bodega", value: "cellar" },
  { label: "Bebidos", value: "tasted" },
] as const;

const FILTER_OPTIONS: { label: string; value: WineType | "all" }[] = [
  { label: "Todos", value: "all" },
  { label: "Tinto", value: "tinto" },
  { label: "Blanco", value: "blanco" },
  { label: "Rosado", value: "rosado" },
  { label: "Espumoso", value: "espumoso" },
  { label: "Otros", value: "otro" },
];

const SORT_OPTIONS = [
  { label: "Recientes", value: "recent" },
  { label: "Fecha de cata", value: "tasting" },
  { label: "Denominación", value: "denomination" },
  { label: "Puntuación", value: "rating" },
  { label: "Precio", value: "price" },
  { label: "Nombre", value: "name" },
];

export default function BibliotecaScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { wines } = useWines();
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [filterType, setFilterType] = useState<WineType | "all">("all");
  const [collectionFilter, setCollectionFilter] = useState<
    "all" | "cellar" | "tasted"
  >("all");
  const [sortBy, setSortBy] = useState<"recent" | "rating" | "price" | "name" | "tasting" | "denomination">(
    "recent",
  );
  const [month, setMonth] = useState("");
  const [denomination, setDenomination] = useState("");
  const [selector, setSelector] = useState<"month" | "denomination" | null>(null);
  const months = useMemo(() => tastingMonthChoices(wines), [wines]);
  const denominations = useMemo(() => denominationChoices(wines), [wines]);
  const activeMonth = months.find(option => option.value === month);
  const activeDenomination = denominations.find(option => option.value === denomination);

  const filtered = useMemo(() => {
    let list = [...wines];

    if (collectionFilter === "cellar") {
      list = list.filter((w) => getWineStockCount(w) > 0);
    } else if (collectionFilter === "tasted") {
      list = list.filter((w) => getWineTastedBottleCount(w) > 0);
    }

    if (filterType !== "all") {
      list = list.filter((w) => {
        if (filterType === "otro")
          return !["tinto", "blanco", "rosado", "espumoso"].includes(w.type);
        return w.type === filterType;
      });
    }

    const dates = new Map<string, string>();
    if (activeMonth || sortBy === "tasting") {
      for (const wine of list) {
        const key = tastingDateKeys(wine).find(date => !activeMonth || date.startsWith(activeMonth.value));
        if (key) dates.set(wine.id, key);
      }
    }
    if (activeMonth) list = list.filter(wine => dates.has(wine.id));
    if (activeDenomination) list = list.filter(wine => denominationKey(wine.denomination) === activeDenomination.value);

    if (search.trim()) {
      const q = catalogText(search);
      const origin = denominationKey(search);
      list = list.filter(
        (w) =>
          [w.name, w.winery, w.country, w.region, w.denomination, w.grapes, w.agingCategory].some(value => catalogText(value).includes(q)) ||
          (origin && denominationKey(w.denomination).includes(origin)) ||
          w.barcode.includes(q) ||
          w.vintage.includes(q) ||
          w.stock.some((entry) => entry.location.toLowerCase().includes(q)) ||
          w.tastings.some((tasting) =>
            tasting.location.toLowerCase().includes(q),
          ),
      );
    }

    list.sort((a, b) => {
      switch (sortBy) {
        case "tasting":
          return (dates.get(b.id) ?? '').localeCompare(dates.get(a.id) ?? '') || b.createdAt.localeCompare(a.createdAt);
        case "denomination": {
          const first = denominationKey(a.denomination);
          const second = denominationKey(b.denomination);
          return Number(!first) - Number(!second) || first.localeCompare(second, 'es') || a.name.localeCompare(b.name, 'es');
        }
        case "rating":
          return getWineAverageRating(b) - getWineAverageRating(a);
        case "price":
          return normalizePriceNumber(b.price) - normalizePriceNumber(a.price);
        case "name":
          return a.name.localeCompare(b.name);
        default:
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
      }
    });

    return list;
  }, [wines, search, filterType, collectionFilter, sortBy, activeMonth, activeDenomination]);

  const cellarBottleCount = useMemo(
    () => wines.reduce((sum, wine) => sum + getWineStockCount(wine), 0),
    [wines],
  );

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom;
  const hasCatalogFilters = Boolean(activeMonth || activeDenomination);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          { paddingTop: topPad + 12, borderBottomColor: colors.border },
        ]}
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.headerTitle, { color: colors.primary }]}>
              Mi Bodega
            </Text>
            <Text style={[styles.headerSub, { color: colors.mutedForeground }]}>
              {hasCatalogFilters ? `${filtered.length} de ` : ''}{wines.length} {wines.length === 1 ? "vino" : "vinos"} ·{" "}
              {cellarBottleCount}{" "}
              {cellarBottleCount === 1
                ? "botella guardada"
                : "botellas guardadas"}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                setShowSearch((s) => !s);
                if (showSearch) setSearch("");
              }}
              style={[
                styles.iconBtn,
                { backgroundColor: colors.secondary, borderRadius: 20 },
              ]}
            >
              <Ionicons
                name={showSearch ? "close" : "search"}
                size={20}
                color={colors.foreground}
              />
            </Pressable>
          </View>
        </View>

        {showSearch && (
          <TextInput
            style={[
              styles.searchInput,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                color: colors.foreground,
                borderRadius: colors.radius,
              },
            ]}
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar vino, bodega, uva, país..."
            placeholderTextColor={colors.mutedForeground}
            autoFocus
            returnKeyType="search"
          />
        )}

        <FlatList
          data={COLLECTION_OPTIONS}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item.value}
          style={styles.collectionList}
          renderItem={({ item }) => {
            const active = collectionFilter === item.value;
            return (
              <Pressable
                onPress={() => setCollectionFilter(item.value)}
                style={[
                  styles.collectionChip,
                  {
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                    borderRadius: 18,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.collectionChipText,
                    { color: active ? "#FFF" : colors.foreground },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />

        <FlatList
          data={FILTER_OPTIONS}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(i) => i.value}
          style={styles.filterList}
          renderItem={({ item }) => {
            const active = filterType === item.value;
            return (
              <Pressable
                onPress={() => setFilterType(item.value)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primary : colors.secondary,
                    borderRadius: 20,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? "#FFF" : colors.mutedForeground },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />

        <View style={styles.catalogControls}>
          {(['month', 'denomination'] as const).map(key => {
            const label = key === 'month' ? 'Mes de cata' : 'Denominación';
            const selection = key === 'month' ? activeMonth : activeDenomination;
            return <Pressable key={key} accessibilityRole="button" accessibilityLabel={selection ? `${label}: ${selection.label}` : label}
              onPress={() => setSelector(key)} style={[styles.catalogButton, { borderColor: selection ? colors.primary : colors.border }]}>
              <Ionicons name={key === 'month' ? 'calendar-outline' : 'pricetag-outline'} size={16} color={colors.primary} />
              <Text numberOfLines={1} style={{ color: colors.foreground, flex: 1, fontSize: 13 }}>{selection?.label ?? label}</Text>
              <Ionicons name="chevron-down" size={14} color={colors.primary} />
            </Pressable>;
          })}
        </View>
        <FlatList
          data={SORT_OPTIONS}
          horizontal
          showsHorizontalScrollIndicator={false}
          keyExtractor={(i) => i.value}
          style={styles.sortList}
          renderItem={({ item }) => {
            const active = sortBy === item.value;
            return (
              <Pressable
                onPress={() => setSortBy(item.value as typeof sortBy)}
                style={[
                  styles.sortChip,
                  { borderColor: active ? colors.primary : colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    { color: active ? colors.primary : colors.mutedForeground },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      {selector === 'month' ? <ChoiceSheet title="Mes de cata" value={activeMonth?.value ?? ''}
        options={months.length ? [{ value: '', label: 'Todos los meses' }, ...months] : []}
        emptyLabel="Todavía no hay catas con fecha" onClose={() => setSelector(null)} onSelect={option => setMonth(option.value)} /> : null}
      {selector === 'denomination' ? <ChoiceSheet title="Denominación de origen" value={activeDenomination?.value ?? ''}
        options={denominations.length ? [{ value: '', label: 'Todas las denominaciones' }, ...denominations] : []}
        emptyLabel="Todavía no hay denominaciones" searchPlaceholder={denominations.length ? 'Buscar denominación' : undefined}
        onClose={() => setSelector(null)} onSelect={option => setDenomination(option.value)} /> : null}
      <FlatList
        data={filtered}
        numColumns={2}
        keyExtractor={(w) => w.id}
        contentContainerStyle={[
          styles.grid,
          { paddingBottom: bottomPad + 100 },
        ]}
        columnWrapperStyle={styles.row}
        showsVerticalScrollIndicator={false}
        scrollEnabled={filtered.length > 0}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons
              name="wine-outline"
              size={56}
              color={colors.mutedForeground}
            />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              {hasCatalogFilters || search || filterType !== "all" || collectionFilter !== "all"
                ? "Sin resultados"
                : "Tu bodega está vacía"}
            </Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              {hasCatalogFilters || search || filterType !== "all" || collectionFilter !== "all"
                ? "Prueba con otros filtros"
                : "Pulsa + para añadir tu primer vino"}
            </Text>
          </View>
        }
        renderItem={({ item }) => <WineCard wine={item} style={styles.card} />}
      />

      <Pressable
        onPress={async () => {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          router.push("/scan");
        }}
        style={[
          styles.fab,
          {
            backgroundColor: colors.primary,
            borderRadius: 30,
            bottom: bottomPad + (Platform.OS === "web" ? 84 : 80),
          },
        ]}
      >
        <Ionicons name="add" size={28} color="#FFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  catalogControls: { flexDirection: 'row', gap: 8, maxWidth: 520, marginBottom: 8 },
  catalogButton: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderWidth: 1, borderRadius: 8 },
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerTitle: { fontSize: 28, fontFamily: "Inter_700Bold" },
  headerSub: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  headerActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  iconBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  searchInput: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    marginBottom: 10,
  },
  collectionList: { marginBottom: 9 },
  collectionChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
  },
  collectionChipText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  filterList: { marginBottom: 8 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, marginRight: 8 },
  filterChipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  sortList: { marginBottom: 4 },
  sortChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginRight: 8,
    borderWidth: 1,
    borderRadius: 12,
  },
  sortChipText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  grid: { padding: 12 },
  row: { gap: 12, marginBottom: 12 },
  card: { flex: 1 },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    gap: 12,
  },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  emptyText: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
  fab: {
    position: "absolute",
    right: 20,
    width: 60,
    height: 60,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
});
