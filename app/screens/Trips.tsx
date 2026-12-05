import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import SectionHeader from '../../components/ui/SectionHeader';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';

const TripsScreen = () => {
  const router = useRouter();
  const { trips, toggleTripTask, removeTrip } = useAppStore();

  const today = new Date();
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const activeTrips = trips.filter((trip) => trip.endDate >= localDate);
  const archivedTrips = trips.filter((trip) => trip.endDate < localDate);
  const confirmDelete = (id: string) => Alert.alert('Delete trip?', 'This removes the trip and its checklist from this device.', [
    { text: 'Keep trip', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeTrip(id) },
  ]);

  return (
    <Screen style={styles.screen}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <LinearGradient colors={['#175D52', '#103D36']} style={styles.hero}>
          <View style={styles.heroBrandRow}>
            <Ionicons name="navigate-circle-outline" size={20} color={Theme.colors.white} />
            <View>
              <Text style={styles.heroBrandLabel}>Trips cockpit</Text>
              <Text style={styles.heroBrandSub}>Plan, monitor, and archive safely</Text>
            </View>
          </View>
          <Text style={styles.heroTitle}>Your journeys</Text>
          <Text style={styles.heroSubtitle}>Keep routes, checklists, and risk intel organised per city.</Text>
          <View style={styles.heroMetaRow}>
            <View>
              <Text style={styles.heroMetaLabel}>Active</Text>
              <Text style={styles.heroMetaValue}>{activeTrips.length}</Text>
            </View>
            <View>
              <Text style={styles.heroMetaLabel}>Archived</Text>
              <Text style={styles.heroMetaValue}>{archivedTrips.length}</Text>
            </View>
            <View>
              <Text style={styles.heroMetaLabel}>Checklist tasks</Text>
              <Text style={styles.heroMetaValue}>
                {activeTrips.reduce((acc, trip) => acc + trip.checklist.length, 0)}
              </Text>
            </View>
          </View>
          <AppButton title="Plan a trip" variant="ghost" onPress={() => router.push('/screens/PlanTrip')} style={styles.heroButton} />
        </LinearGradient>

        <SectionHeader title="Current plans" subtitle="Plans saved on this device" icon="map-outline" />
        {activeTrips.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No planned trips. Add a city and dates to create your preparation checklist.</Text>
          </Card>
        ) : (
          activeTrips.map((trip) => (
            <Card key={trip.id} style={styles.tripCard}>
              <View style={styles.tripHeader}>
                <View>
                  <Text style={styles.tripCity}>{trip.city}</Text>
                  <Text style={styles.tripDates}>
                    {trip.startDate} → {trip.endDate}
                  </Text>
                </View>
                <View style={[styles.riskBadge, riskVariants[trip.riskLevel]]}>
                  <Text style={styles.riskLabel}>{trip.riskLevel === 'unknown' ? 'NOT ASSESSED' : trip.riskLevel.toUpperCase()}</Text>
                </View>
              </View>
              {trip.checklist.length > 0 ? (
                <View style={styles.checklist}>
                  {trip.checklist.map((item) => (
                    <TouchableOpacity key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: item.completed }} onPress={() => toggleTripTask(trip.id, item.id)} style={styles.checkItem}>
                      <Ionicons
                        name={item.completed ? 'checkmark-circle' : 'ellipse-outline'}
                        size={18}
                        color={item.completed ? Theme.colors.success : Theme.colors.subtleText}
                      />
                      <Text style={styles.checkLabel}>{item.task}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.checkEmpty}>Add pre-departure tasks so nothing slips.</Text>
              )}
              <AppButton title="Delete trip" variant="ghost" onPress={() => confirmDelete(trip.id)} style={{ marginTop: 16 }} />
            </Card>
          ))
        )}

        <SectionHeader title="Past trips" subtitle="Completed journeys" icon="albums-outline" />
        {archivedTrips.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyText}>No archived trips yet.</Text>
          </Card>
        ) : (
          archivedTrips.map((trip) => (
            <View key={trip.id}>
              <Card style={styles.tripCard}>
                <View style={styles.tripHeader}>
                  <View>
                    <Text style={styles.tripCity}>{trip.city}</Text>
                    <Text style={styles.tripDates}>
                      {trip.startDate} → {trip.endDate}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward-outline" size={20} color={Theme.colors.subtleText} />
                </View>
                <Text style={styles.pastSummary}>Checklist completed: {trip.checklist.filter(task => task.completed).length}/{trip.checklist.length}</Text>
                <AppButton title="Delete trip" variant="ghost" onPress={() => confirmDelete(trip.id)} />
              </Card>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  screen: {
    backgroundColor: Theme.colors.background,
  },
  hero: {
    borderRadius: Theme.radius.lg,
    padding: Theme.spacing.lg,
    marginBottom: Theme.spacing.lg,
  },
  heroBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Theme.spacing.sm,
    marginBottom: Theme.spacing.sm,
  },
  heroBrandLabel: {
    fontFamily: Theme.font.family.sansBold,
    color: Theme.colors.white,
    textTransform: 'uppercase',
    fontSize: Theme.font.size.sm,
  },
  heroBrandSub: {
    fontFamily: Theme.font.family.sans,
    color: 'rgba(255,255,255,0.7)',
    fontSize: Theme.font.size.xs,
  },
  heroTitle: {
    fontFamily: Theme.font.family.sansBold,
    fontSize: Theme.font.size.xl,
    color: Theme.colors.white,
  },
  heroSubtitle: {
    fontFamily: Theme.font.family.sans,
    color: 'rgba(255,255,255,0.85)',
    marginVertical: Theme.spacing.sm,
  },
  heroMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: Theme.spacing.md,
  },
  heroMetaLabel: {
    color: 'rgba(255,255,255,0.7)',
    fontFamily: Theme.font.family.sans,
  },
  heroMetaValue: {
    color: Theme.colors.white,
    fontFamily: Theme.font.family.sansBold,
    fontSize: Theme.font.size.lg,
  },
  heroButton: {
    backgroundColor: Theme.colors.white,
  },
  emptyCard: {
    marginBottom: Theme.spacing.lg,
  },
  emptyText: {
    fontFamily: Theme.font.family.sans,
    color: Theme.colors.subtleText,
  },
  tripCard: {
    marginBottom: Theme.spacing.lg,
  },
  tripHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Theme.spacing.sm,
  },
  tripCity: {
    fontFamily: Theme.font.family.sansBold,
    fontSize: Theme.font.size.lg,
    color: Theme.colors.text,
  },
  tripDates: {
    fontFamily: Theme.font.family.sans,
    color: Theme.colors.subtleText,
  },
  riskBadge: {
    borderRadius: Theme.radius.full,
    paddingHorizontal: Theme.spacing.md,
    paddingVertical: Theme.spacing.xs,
  },
  riskLow: {
    backgroundColor: 'rgba(76,175,80,0.15)',
  },
  riskMedium: {
    backgroundColor: 'rgba(255,193,7,0.2)',
  },
  riskHigh: {
    backgroundColor: 'rgba(244,67,54,0.2)',
  },
  riskLabel: {
    fontFamily: Theme.font.family.sansBold,
    color: Theme.colors.text,
  },
  checklist: {
    marginTop: Theme.spacing.sm,
    gap: Theme.spacing.sm,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Theme.spacing.sm,
  },
  checkLabel: {
    fontFamily: Theme.font.family.sans,
    color: Theme.colors.text,
  },
  checkEmpty: {
    fontFamily: Theme.font.family.sans,
    color: Theme.colors.subtleText,
  },
  pastSummary: {
    fontFamily: Theme.font.family.sans,
    color: Theme.colors.subtleText,
  },
});

const riskVariants: Record<'low' | 'medium' | 'high' | 'unknown', StyleProp<ViewStyle>> = {
  unknown: { backgroundColor: Theme.colors.lightGray },
  low: styles.riskLow,
  medium: styles.riskMedium,
  high: styles.riskHigh,
};

export default TripsScreen;
