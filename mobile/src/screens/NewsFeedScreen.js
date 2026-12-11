import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  Modal,
  Linking,
  ActivityIndicator,
  RefreshControl,
  Image,
  Platform,
  TextInput,
  Alert
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as signalR from '@microsoft/signalr'
import { useAppTheme } from '../theme/colors'
import { getNews, createNews, deleteNews, getPendingNews, approveNews, getExternalNews, reactToNews } from '../services/newsService'
import { getCurrentUser } from '../services/authService'
import { getWebMapUrl, DEV_PC_IP, PUBLIC_HTTPS_URL } from '../config'

const resolveNewsImageUrl = (url) => {
  if (!url || typeof url !== 'string') return null
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url
  const clean = url.startsWith('/') ? url : `/${url}`
  const origin = PUBLIC_HTTPS_URL || `http://${DEV_PC_IP}:5000`
  return `${origin}${clean}`
}

const CANTONES = ['todos', 'Cartago', 'Turrialba', 'Tarrazú']
const NEWS_CATEGORIES = ['Comunitario', 'Vial', 'Agua y Alcantarillado', 'Alerta CNE', 'Electricidad']
const REACTION_OPTIONS = [
  { type: 'useful', emoji: '👍', label: 'Útil' },
  { type: 'affects', emoji: '⚠️', label: 'Me afecta' },
  { type: 'thanks', emoji: '🙏', label: 'Gracias' }
]

export default function NewsFeedScreen() {
  const { colors, shadows } = useAppTheme()
  const styles = useMemo(() => createStyles(colors, shadows), [colors, shadows])
  const [news, setNews] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [selectedCanton, setSelectedCanton] = useState('todos')
  const [selectedCategory, setSelectedCategory] = useState('todos')
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [selectedArticle, setSelectedArticle] = useState(null)
  const [currentUser, setCurrentUser] = useState(null)

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newCanton, setNewCanton] = useState('Cartago')
  const [newCategory, setNewCategory] = useState('Comunitario')
  const [newSummary, setNewSummary] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newIsUrgent, setNewIsUrgent] = useState(false)
  const [feedTab, setFeedTab] = useState('cantonal') // 'cantonal' | 'prensa'
  const [pendingNews, setPendingNews] = useState([])
  const [externalNews, setExternalNews] = useState([])
  const [loadingExternal, setLoadingExternal] = useState(false)

  useFocusEffect(
    useCallback(() => {
      getCurrentUser().then(setCurrentUser).catch(() => {})
    }, [])
  )

  const isAdmin = currentUser?.userType === 'Official'

  const handleReaction = async (articleId, reactionType) => {
    if (!currentUser) {
      Alert.alert('Inicia sesión', 'Inicia sesión para reaccionar a las noticias.')
      return
    }
    if (isAdmin) {
      Alert.alert('Solo vecinos', 'Los administradores solo visualizan el conteo de reacciones vecinales.')
      return
    }
    try {
      const res = await reactToNews(articleId, reactionType)
      if (!res) return
      setNews(prev => prev.map(n => n.id === articleId
        ? { ...n, reactions: res.reactions, userReaction: res.userReaction }
        : n))
      setSelectedArticle(prev => (prev && prev.id === articleId
        ? { ...prev, reactions: res.reactions, userReaction: res.userReaction }
        : prev))
    } catch {
      Alert.alert('Error', 'No se pudo guardar tu reacción.')
    }
  }

  const fetchNews = useCallback(async () => {
    try {
      setLoading(true)
      const data = await getNews({
        canton: selectedCanton,
        category: selectedCategory,
        urgentOnly
      })
      setNews(data)
      if (isAdmin) {
        const pend = await getPendingNews()
        setPendingNews(pend)
      } else {
        setPendingNews([])
      }
    } catch {
      // Ignorar error
    } finally {
      setLoading(false)
    }
  }, [selectedCanton, selectedCategory, urgentOnly, isAdmin])

  const loadExternal = useCallback(async () => {
    setLoadingExternal(true)
    try {
      const items = await getExternalNews(selectedCanton)
      setExternalNews(items)
    } finally {
      setLoadingExternal(false)
    }
  }, [selectedCanton])

  useEffect(() => {
    if (feedTab === 'prensa') {
      loadExternal()
    }
  }, [feedTab, loadExternal])

  useEffect(() => {
    fetchNews()

    let connection = null
    try {
      const hubUrl = PUBLIC_HTTPS_URL
        ? `${PUBLIC_HTTPS_URL}/chatHub`
        : (Platform.OS === 'web'
          ? 'http://localhost:5000/chatHub'
          : `http://${DEV_PC_IP}:5000/chatHub`)

      connection = new signalR.HubConnectionBuilder()
        .withUrl(hubUrl)
        .configureLogging(signalR.LogLevel.None)
        .withAutomaticReconnect([0, 1000, 2000, 5000])
        .build()

      connection.on('NewsUpdated', () => {
        fetchNews()
      })

      connection.start().catch(() => {})
    } catch {
      // Silencioso
    }

    return () => {
      if (connection) {
        connection.stop()
      }
    }
  }, [fetchNews])

  const onRefresh = async () => {
    setRefreshing(true)
    await fetchNews()
    setRefreshing(false)
  }

  const getCategoryColor = (cat) => {
    switch (cat) {
      case 'Vial': return colors.vial
      case 'Agua y Alcantarillado': return colors.water
      case 'Alerta CNE': return colors.cne
      case 'Electricidad': return colors.electric
      default: return colors.community
    }
  }

  return (
    <View style={styles.container}>
      {/* Barra de Filtros por Cantón */}
      <View style={styles.filtersWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cantonChipsContainer}
        >
          {CANTONES.map(canton => {
            const isSelected = selectedCanton.toLowerCase() === canton.toLowerCase()
            return (
              <TouchableOpacity
                key={canton}
                style={[styles.cantonChip, isSelected && styles.cantonChipActive]}
                onPress={() => setSelectedCanton(canton)}
                activeOpacity={0.7}
              >
                <Text style={[styles.cantonChipText, isSelected && styles.cantonChipTextActive]}>
                  {canton === 'todos' ? '🌐 Todos los Cantones' : canton}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>

        {/* Filtros de Categoría y Urgentes (solo Boletín Cantonal) + Botón Publicar/Proponer */}
        {feedTab === 'cantonal' && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.cantonChipsContainer}
          >
            {['todos', ...NEWS_CATEGORIES].map(category => {
              const isSelected = selectedCategory.toLowerCase() === category.toLowerCase()
              return (
                <TouchableOpacity
                  key={category}
                  style={[styles.cantonChip, isSelected && styles.cantonChipActive]}
                  onPress={() => setSelectedCategory(category)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.cantonChipText, isSelected && styles.cantonChipTextActive]}>
                    {category === 'todos' ? '🏷️ Todas' : category}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>
        )}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {feedTab === 'cantonal' && (
            <TouchableOpacity
              style={[styles.urgentFilterToggle, { flex: 1 }, urgentOnly && styles.urgentFilterToggleActive]}
              onPress={() => setUrgentOnly(!urgentOnly)}
              activeOpacity={0.7}
            >
              <Ionicons
                name={urgentOnly ? 'flame' : 'flame-outline'}
                size={15}
                color={urgentOnly ? '#ffffff' : colors.cne}
              />
              <Text style={[styles.urgentFilterText, urgentOnly && styles.urgentFilterTextActive]}>
                Solo Urgentes
              </Text>
            </TouchableOpacity>
          )}

          {currentUser && (
            <TouchableOpacity
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                backgroundColor: colors.primary,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 10,
              }}
              onPress={() => setShowCreateModal(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="add-circle" size={16} color="#ffffff" />
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 12.5 }}>
                {isAdmin ? 'Publicar' : 'Proponer'}
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Selector Boletín Cantonal vs Prensa Local (CR) */}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <TouchableOpacity
            onPress={() => setFeedTab('cantonal')}
            style={{
              flex: 1,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 10,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              backgroundColor: feedTab === 'cantonal' ? colors.primary : colors.bgSubtle,
              borderWidth: 1,
              borderColor: feedTab === 'cantonal' ? colors.primary : colors.border,
            }}
          >
            <Ionicons name={feedTab === 'cantonal' ? 'megaphone' : 'megaphone-outline'} size={15} color={feedTab === 'cantonal' ? '#ffffff' : colors.textMain} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: feedTab === 'cantonal' ? '#ffffff' : colors.textMain }}>
              Boletín ({news.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFeedTab('prensa')}
            style={{
              flex: 1,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 10,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              backgroundColor: feedTab === 'prensa' ? colors.primary : colors.bgSubtle,
              borderWidth: 1,
              borderColor: feedTab === 'prensa' ? colors.primary : colors.border,
            }}
          >
            <Ionicons name={feedTab === 'prensa' ? 'globe' : 'globe-outline'} size={15} color={feedTab === 'prensa' ? '#ffffff' : colors.textMain} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: feedTab === 'prensa' ? '#ffffff' : colors.textMain }}>
              Prensa Local (CR)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Bandeja de Moderación (Solo Administradores) */}
      {isAdmin && pendingNews.length > 0 && feedTab === 'cantonal' && (
        <View style={{
          marginHorizontal: 14,
          marginTop: 10,
          padding: 12,
          borderRadius: 12,
          backgroundColor: colors.bgCard,
          borderWidth: 1.5,
          borderColor: '#f59e0b',
        }}>
          <Text style={{ color: '#d97706', fontWeight: '800', fontSize: 13, marginBottom: 8 }}>
            🛡️ Pendientes de Aprobación ({pendingNews.length})
          </Text>
          {pendingNews.map((p) => (
            <View
              key={`mob-pend-${p.id}`}
              style={{
                padding: 10,
                borderRadius: 10,
                backgroundColor: colors.bgSubtle,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 8,
              }}
            >
              <Text style={{ color: colors.textMain, fontWeight: '700', fontSize: 13 }}>{p.title}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                {p.authorEntity} • {p.canton} • {p.category}
              </Text>
              <Text style={{ color: colors.textMain, fontSize: 12, marginTop: 4 }} numberOfLines={3}>
                {p.content}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <TouchableOpacity
                  onPress={async () => {
                    const ok = await approveNews(p.id)
                    if (ok) {
                      Alert.alert('Aprobada', 'La noticia vecinal fue aprobada y publicada.')
                      fetchNews()
                    } else {
                      Alert.alert('Error', 'No se pudo aprobar la noticia.')
                    }
                  }}
                  style={{ flex: 1, backgroundColor: '#10b981', paddingVertical: 8, borderRadius: 8, alignItems: 'center' }}
                >
                  <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 12 }}>✓ Aprobar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    const ok = await deleteNews(p.id)
                    if (ok) {
                      fetchNews()
                    } else {
                      Alert.alert('Error', 'No se pudo rechazar la noticia.')
                    }
                  }}
                  style={{ flex: 1, backgroundColor: '#dc2626', paddingVertical: 8, borderRadius: 8, alignItems: 'center' }}
                >
                  <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 12 }}>✕ Rechazar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {feedTab === 'prensa' ? (
        loadingExternal ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>Cargando prensa local de Costa Rica...</Text>
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 14, gap: 12 }}
            refreshControl={<RefreshControl refreshing={loadingExternal} onRefresh={loadExternal} colors={[colors.primary]} />}
          >
            {externalNews.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="globe-outline" size={38} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>Sin noticias externas disponibles</Text>
                <Text style={styles.emptyDesc}>Desliza hacia abajo para reintentar o cambia el cantón.</Text>
              </View>
            ) : (
              externalNews.map((ext) => (
                <TouchableOpacity
                  key={ext.id}
                  style={[styles.newsCard, { borderTopWidth: 3, borderTopColor: colors.primary }]}
                  activeOpacity={0.85}
                  onPress={() => Linking.openURL(ext.link)}
                >
                  <View style={{ padding: 14 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <View style={{ backgroundColor: colors.bgSubtle, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: colors.primary }}>{ext.canton}</Text>
                        </View>
                        <View style={{ backgroundColor: colors.bgSubtle, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, flexShrink: 1 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMain }} numberOfLines={1}>
                            📰 {ext.source}
                          </Text>
                        </View>
                      </View>
                      <Text style={{ fontSize: 11, color: colors.textMuted }}>
                        {new Date(ext.publishedAt).toLocaleDateString('es-CR', { day: 'numeric', month: 'short' })}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 15.5, fontWeight: '800', color: colors.textMain, lineHeight: 21, marginBottom: ext.summary ? 6 : 12 }}>
                      {ext.title}
                    </Text>
                    {!!ext.summary && (
                      <Text style={{ fontSize: 12.5, color: colors.textMuted, lineHeight: 18, marginBottom: 12 }} numberOfLines={3}>
                        {ext.summary}
                      </Text>
                    )}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted, fontWeight: '600' }}>Prensa Nacional CR</Text>
                      <View style={{ backgroundColor: colors.bgSubtle, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={{ fontSize: 11.5, color: colors.primary, fontWeight: '800' }}>Leer nota</Text>
                        <Ionicons name="open-outline" size={12} color={colors.primary} />
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        )
      ) : (
        loading && !refreshing ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Sincronizando boletín cantonal...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.newsList}
          contentContainerStyle={styles.newsListContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
        >
          {news.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="newspaper-outline" size={44} color={colors.textLight} />
              <Text style={styles.emptyTitle}>Sin comunicados recientes</Text>
              <Text style={styles.emptyDesc}>No hay avisos para los filtros seleccionados.</Text>
            </View>
          ) : (
            news.map(article => {
              const catColor = getCategoryColor(article.category)
              return (
                <TouchableOpacity
                  key={article.id}
                  style={styles.newsCard}
                  activeOpacity={0.85}
                  onPress={() => setSelectedArticle(article)}
                >
                  {/* Fotografía de la Noticia */}
                  {article.imageUrl && (
                    <View style={styles.cardImageContainer}>
                      <Image source={{ uri: resolveNewsImageUrl(article.imageUrl) }} style={styles.cardBannerImage} resizeMode="cover" />
                    </View>
                  )}

                  <View style={styles.cardBodyPadding}>
                    <View style={styles.newsCardHeader}>
                      <View style={styles.badgeRow}>
                        <View style={[styles.categoryBadge, { backgroundColor: catColor + '18' }]}>
                          <Text style={[styles.categoryBadgeText, { color: catColor }]}>
                            {article.category}
                          </Text>
                        </View>
                        <View style={styles.cantonBadge}>
                          <Ionicons name="location-sharp" size={11} color={colors.primary} />
                          <Text style={styles.cantonBadgeText}>{article.canton}</Text>
                        </View>
                      </View>

                      {article.isUrgent && (
                        <View style={styles.urgentBadge}>
                          <Ionicons name="alert-circle" size={12} color="#ffffff" />
                          <Text style={styles.urgentBadgeText}>URGENTE</Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.newsTitle}>{article.title}</Text>
                    <Text style={styles.newsSummary} numberOfLines={2}>{article.summary}</Text>

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                      {REACTION_OPTIONS.map((opt) => {
                        const count = article.reactions?.[opt.type] || 0
                        const active = article.userReaction === opt.type
                        return (
                          <TouchableOpacity
                            key={`${article.id}-${opt.type}`}
                            onPress={() => handleReaction(article.id, opt.type)}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              paddingHorizontal: 9,
                              paddingVertical: 4,
                              borderRadius: 999,
                              borderWidth: 1,
                              borderColor: active ? colors.primary : colors.border,
                              backgroundColor: active ? (colors.bgSubtle) : colors.bgCard
                            }}
                          >
                            <Text style={{ fontSize: 12 }}>{opt.emoji}</Text>
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? colors.primary : colors.textMain }}>
                              {opt.label}{count > 0 ? ` ${count}` : ''}
                            </Text>
                          </TouchableOpacity>
                        )
                      })}
                    </View>

                    <View style={styles.newsFooter}>
                      <Text style={styles.newsAuthor} numberOfLines={1}>{article.authorEntity}</Text>
                      <View style={styles.newsActionsRow}>
                        <TouchableOpacity
                          style={styles.btnCardMapLink}
                          onPress={() => {
                            const url = getWebMapUrl(article.lat, article.lng, article.title)
                            Linking.openURL(url)
                          }}
                        >
                          <Ionicons name="navigate" size={12} color={colors.primary} />
                          <Text style={styles.btnCardMapLinkText}>Mapa</Text>
                        </TouchableOpacity>
                        <Ionicons name="chevron-forward" size={16} color={colors.primary} />
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              )
            })
          )}
        </ScrollView>
      ))}

      {/* Modal de Detalle de Noticia */}
      {selectedArticle && (
        <Modal
          visible={!!selectedArticle}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setSelectedArticle(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalTopBar}>
                <View style={[styles.categoryBadge, { backgroundColor: getCategoryColor(selectedArticle.category) + '20' }]}>
                  <Text style={[styles.categoryBadgeText, { color: getCategoryColor(selectedArticle.category) }]}>
                    {selectedArticle.category} • {selectedArticle.canton}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.btnCloseModal}
                  onPress={() => setSelectedArticle(null)}
                >
                  <Ionicons name="close" size={22} color={colors.textMain} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll}>
                {/* Video oficial si existe */}
                {selectedArticle.videoUrl && (
                  <View style={styles.modalVideoBadge}>
                    <Ionicons name="film" size={16} color={colors.primary} />
                    <Text style={styles.modalVideoBadgeText}>Video oficial disponible en el portal</Text>
                  </View>
                )}

                {/* Fotografía de la Noticia */}
                {selectedArticle.imageUrl && (
                  <View style={styles.modalImageWrapper}>
                    <Image source={{ uri: resolveNewsImageUrl(selectedArticle.imageUrl) }} style={styles.modalImage} resizeMode="cover" />
                  </View>
                )}

                <Text style={styles.modalTitle}>{selectedArticle.title}</Text>

                <View style={styles.modalMetaRow}>
                  <Ionicons name="business" size={14} color={colors.primary} />
                  <Text style={styles.modalMetaText}>{selectedArticle.authorEntity}</Text>
                </View>

                <Text style={styles.modalBodyText}>{selectedArticle.content}</Text>

                {/* Botón de Mapa en Tiempo Real en la App Web */}
                <TouchableOpacity
                  style={styles.btnOpenMapRealtime}
                  onPress={() => {
                    const url = getWebMapUrl(selectedArticle.lat, selectedArticle.lng, selectedArticle.title)
                    setSelectedArticle(null)
                    Linking.openURL(url)
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="map" size={17} color="#ffffff" />
                  <Text style={styles.btnOpenMapRealtimeText}>Ver punto exacto en el Mapa en Tiempo Real</Text>
                </TouchableOpacity>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {REACTION_OPTIONS.map((opt) => {
                    const count = selectedArticle.reactions?.[opt.type] || 0
                    const active = selectedArticle.userReaction === opt.type
                    return (
                      <TouchableOpacity
                        key={`modal-${selectedArticle.id}-${opt.type}`}
                        onPress={() => handleReaction(selectedArticle.id, opt.type)}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 11,
                          paddingVertical: 6,
                          borderRadius: 999,
                          borderWidth: 1,
                          borderColor: active ? colors.primary : colors.border,
                          backgroundColor: active ? colors.bgSubtle : colors.bgCard
                        }}
                      >
                        <Text style={{ fontSize: 13 }}>{opt.emoji}</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: active ? colors.primary : colors.textMain }}>
                          {opt.label}{count > 0 ? ` (${count})` : ''}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>

                {isAdmin && (
                  <TouchableOpacity
                    style={{
                      marginTop: 10,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      backgroundColor: '#dc2626',
                      paddingVertical: 11,
                      borderRadius: 10,
                    }}
                    onPress={() => {
                      Alert.alert('Eliminar noticia', '¿Deseas eliminar este comunicado oficial?', [
                        { text: 'Cancelar', style: 'cancel' },
                        {
                          text: 'Eliminar',
                          style: 'destructive',
                          onPress: async () => {
                            const ok = await deleteNews(selectedArticle.id)
                            if (ok) {
                              setSelectedArticle(null)
                              fetchNews()
                            } else {
                              Alert.alert('Error', 'No se pudo eliminar la noticia.')
                            }
                          }
                        }
                      ])
                    }}
                  >
                    <Ionicons name="trash-outline" size={16} color="#ffffff" />
                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>Eliminar Noticia</Text>
                  </TouchableOpacity>
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}

      {/* Modal Publicar Noticia (Solo Administradores) */}
      <Modal
        visible={showCreateModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCreateModal(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: colors.bgCard, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '88%', padding: 18 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 16.5, fontWeight: '800', color: colors.textMain }}>
                  {isAdmin ? 'Publicar Comunicado Oficial' : 'Proponer Noticia Vecinal'}
                </Text>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                  Emisor: {isAdmin ? (currentUser?.entity || `Municipalidad de ${newCanton}`) : `Aporte Vecinal • ${currentUser?.fullName || currentUser?.username}`}
                  {!isAdmin ? ' (espera aprobación)' : ''}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowCreateModal(false)} style={{ padding: 6 }}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 4 }}>Título *</Text>
              <TextInput
                style={{ backgroundColor: colors.bgSubtle, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: colors.textMain, marginBottom: 10 }}
                placeholder="Ej: Cierre temporal de vía en Cartago"
                placeholderTextColor={colors.textMuted}
                value={newTitle}
                onChangeText={setNewTitle}
              />

              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 }}>Cantón</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {['Cartago', 'Turrialba', 'Tarrazú'].map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setNewCanton(c)}
                    style={{
                      flex: 1,
                      paddingVertical: 8,
                      borderRadius: 8,
                      alignItems: 'center',
                      backgroundColor: newCanton === c ? colors.primary : colors.bgSubtle,
                      borderWidth: 1,
                      borderColor: newCanton === c ? colors.primary : colors.border,
                    }}
                  >
                    <Text style={{ color: newCanton === c ? '#ffffff' : colors.textMain, fontWeight: '700', fontSize: 12.5 }}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 }}>Categoría</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {NEWS_CATEGORIES.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setNewCategory(cat)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 16,
                        backgroundColor: newCategory === cat ? colors.primary : colors.bgSubtle,
                        borderWidth: 1,
                        borderColor: newCategory === cat ? colors.primary : colors.border,
                      }}
                    >
                      <Text style={{ color: newCategory === cat ? '#ffffff' : colors.textMain, fontWeight: '700', fontSize: 12 }}>{cat}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 4 }}>Resumen (opcional)</Text>
              <TextInput
                style={{ backgroundColor: colors.bgSubtle, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: colors.textMain, marginBottom: 10 }}
                placeholder="Resumen breve del comunicado"
                placeholderTextColor={colors.textMuted}
                value={newSummary}
                onChangeText={setNewSummary}
              />

              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 4 }}>Contenido *</Text>
              <TextInput
                style={{ backgroundColor: colors.bgSubtle, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, color: colors.textMain, minHeight: 90, textAlignVertical: 'top', marginBottom: 10 }}
                placeholder="Detalle fechas, horarios o indicaciones..."
                placeholderTextColor={colors.textMuted}
                multiline
                value={newContent}
                onChangeText={setNewContent}
              />

              {isAdmin && (
                <TouchableOpacity
                  onPress={() => setNewIsUrgent(!newIsUrgent)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}
                >
                  <Ionicons name={newIsUrgent ? 'checkbox' : 'square-outline'} size={20} color={newIsUrgent ? '#dc2626' : colors.textMuted} />
                  <Text style={{ color: colors.textMain, fontWeight: '700', fontSize: 13 }}>Marcar como aviso URGENTE</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                disabled={publishing}
                onPress={async () => {
                  if (!newTitle.trim() || !newContent.trim()) {
                    Alert.alert('Campos requeridos', 'Ingresa título y contenido para publicar la noticia.')
                    return
                  }
                  setPublishing(true)
                  try {
                    const created = await createNews({
                      title: newTitle.trim(),
                      summary: newSummary.trim() || newTitle.trim(),
                      content: newContent.trim(),
                      category: newCategory,
                      canton: newCanton,
                      district: 'Todo el cantón',
                      authorEntity: isAdmin
                        ? (currentUser?.entity || `Municipalidad de ${newCanton}`)
                        : `Aporte Vecinal • ${currentUser?.fullName || currentUser?.username}`,
                      isUrgent: isAdmin ? newIsUrgent : false
                    })
                    if (created) {
                      setNewTitle('')
                      setNewSummary('')
                      setNewContent('')
                      setNewIsUrgent(false)
                      setShowCreateModal(false)
                      Alert.alert(
                        isAdmin ? 'Publicado' : 'Enviado a revisión',
                        isAdmin
                          ? 'El comunicado oficial ya está publicado.'
                          : 'Tu aporte vecinal fue enviado y aparecerá al ser aprobado por un administrador.'
                      )
                      fetchNews()
                    } else {
                      Alert.alert('Error', 'No se pudo enviar la noticia. Inicia sesión e intenta de nuevo.')
                    }
                  } finally {
                    setPublishing(false)
                  }
                }}
                style={{
                  backgroundColor: colors.primary,
                  paddingVertical: 13,
                  borderRadius: 12,
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 14 }}>
                  {publishing ? 'Publicando...' : 'Publicar Comunicado'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const createStyles = (colors, shadows) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgPage,
  },
  filtersWrapper: {
    backgroundColor: colors.bgCard,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 8,
  },
  cantonChipsContainer: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  cantonChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.bgSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cantonChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  cantonChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textMuted,
  },
  cantonChipTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  urgentFilterToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.urgencyHighBg,
  },
  urgentFilterToggleActive: {
    backgroundColor: colors.cne,
  },
  urgentFilterText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.cne,
  },
  urgentFilterTextActive: {
    color: '#ffffff',
  },
  newsList: {
    flex: 1,
  },
  newsListContent: {
    padding: 16,
    gap: 14,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: colors.textMuted,
  },
  emptyCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 30,
    alignItems: 'center',
    marginTop: 40,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textMain,
    marginTop: 10,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  newsCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 0,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.sm,
  },
  cardImageContainer: {
    width: '100%',
    height: 140,
    backgroundColor: colors.bgSubtle,
    position: 'relative',
  },
  cardBannerImage: {
    width: '100%',
    height: '100%',
  },
  cardBodyPadding: {
    padding: 14,
  },
  newsCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cantonBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  cantonBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.textMuted,
  },
  urgentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.cne,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  urgentBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  newsTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textMain,
    lineHeight: 21,
    marginBottom: 6,
  },
  newsSummary: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
    marginBottom: 12,
  },
  newsFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.bgSubtle,
    paddingTop: 10,
  },
  newsAuthor: {
    fontSize: 11.5,
    color: colors.textLight,
    fontWeight: '600',
    flex: 1,
  },
  newsActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  btnCardMapLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary + '15',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  btnCardMapLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.primary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    maxHeight: '85%',
  },
  modalTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  btnCloseModal: {
    padding: 4,
  },
  modalScroll: {
    marginBottom: 20,
  },
  modalVideoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary + '14',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  modalVideoBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  modalImageWrapper: {
    width: '100%',
    height: 190,
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 14,
    position: 'relative',
    backgroundColor: colors.bgSubtle,
  },
  modalImage: {
    width: '100%',
    height: 190,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textMain,
    lineHeight: 25,
    marginBottom: 10,
  },
  modalMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
  },
  modalMetaText: {
    fontSize: 12.5,
    color: colors.primary,
    fontWeight: '600',
  },
  modalBodyText: {
    fontSize: 14,
    color: colors.textMain,
    lineHeight: 22,
    marginBottom: 20,
  },
  btnOpenMapRealtime: {
    backgroundColor: '#dc2626',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 10,
    marginBottom: 8,
  },
  btnOpenMapRealtimeText: {
    color: '#ffffff',
    fontSize: 13.5,
    fontWeight: '700',
  },
})
