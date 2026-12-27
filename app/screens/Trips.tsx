import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { useAppStore, type Trip } from '../../src/store/use-app-store';

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function TripCard({ trip, archived, onToggle, onDelete }: {
  trip: Trip;
  archived: boolean;
  onToggle: (taskId: string) => void;
  onDelete: () => void;
}) {
  const total = trip.checklist.length;
  const completed = trip.checklist.filter(task => task.completed).length;
  const progressLabel = `${completed} of ${total} tasks complete`;
  return (
    <Card style={styles.tripCard}>
      <View style={styles.tripHeader}>
        <View style={styles.tripIcon}><Ionicons name="airplane-outline" size={23} color={Theme.colors.primary} /></View>
        <View style={styles.tripDetails}>
          <Text accessibilityRole="header" style={styles.city}>{trip.city}</Text>
          <Text style={styles.copy}>{formatDate(trip.startDate)} – {formatDate(trip.endDate)}</Text>
        </View>
      </View>
      {total > 0 ? (
        <View style={styles.progress}>
          <Text style={styles.progressLabel}>{progressLabel}</Text>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Trip preparation"
            accessibilityValue={{ min: 0, max: total, now: completed }}
            style={styles.track}
          >
            <View style={[styles.fill, { width: `${completed / total * 100}%` }]} />
          </View>
        </View>
      ) : <Text style={styles.copy}>No checklist tasks for this trip.</Text>}
      {!archived && total > 0 && (
        <View>
          {trip.checklist.map(task => (
            <Pressable
              key={task.id}
              accessibilityRole="checkbox"
              accessibilityLabel={task.task}
              accessibilityState={{ checked: task.completed }}
              onPress={() => onToggle(task.id)}
              style={({ pressed }) => [styles.task, pressed && styles.pressed]}
            >
              <Ionicons
                name={task.completed ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={task.completed ? Theme.colors.primary : Theme.colors.subtleText}
              />
              <Text style={[styles.taskText, task.completed && styles.doneText]}>{task.task}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel={`Delete trip to ${trip.city}`} onPress={onDelete} style={styles.delete}>
        <Ionicons name="trash-outline" size={17} color={Theme.colors.emergencyDark} />
        <Text style={styles.deleteText}>Delete trip</Text>
      </Pressable>
    </Card>
  );
}

export default function TripsScreen() {
  const router = useRouter();
  const { trips, toggleTripTask, removeTrip } = useAppStore();
  const today = new Date();
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const current = trips.filter(trip => trip.endDate >= localDate).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const past = trips.filter(trip => trip.endDate < localDate).sort((a, b) => b.endDate.localeCompare(a.endDate));
  const confirmDelete = (trip: Trip) => Alert.alert(
    `Delete trip to ${trip.city}?`,
    'This removes the trip and checklist. Any server arrival alerts remain scheduled until you cancel them online.',
    [
      { text: 'Keep trip', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => removeTrip(trip.id) },
    ],
  );
  const renderTrip = (trip: Trip, archived: boolean) => (
    <TripCard
      key={trip.id}
      trip={trip}
      archived={archived}
      onToggle={taskId => toggleTripTask(trip.id, taskId)}
      onDelete={() => confirmDelete(trip)}
    />
  );

  return (
    <Screen scrollable contentStyle={styles.content}>
      <AppButton
        title="Plan a trip"
        style={styles.planButton}
        icon={<Ionicons name="add" size={22} color={Theme.colors.white} />}
        onPress={() => router.push('/screens/PlanTrip')}
      />
      <Text style={styles.copy}>Saving a trip creates a local checklist. Schedule a separate arrival alert to request a missed check-in text.</Text>
      <AppButton title="Itinerary arrival alerts" variant="ghost" onPress={() => router.push('/screens/ItineraryAlerts')} />
      <Text accessibilityRole="header" style={styles.heading}>Current and upcoming</Text>
      {current.length ? current.map(trip => renderTrip(trip, false)) : (
        <Card style={styles.empty}>
          <View style={styles.tripIcon}><Ionicons name="calendar-outline" size={23} color={Theme.colors.primary} /></View>
          <Text style={styles.city}>No upcoming trips</Text>
          <Text style={styles.copy}>Add a destination and dates to get a preparation checklist.</Text>
        </Card>
      )}
      {past.length > 0 && (
        <>
          <Text accessibilityRole="header" style={styles.heading}>Past trips</Text>
          {past.map(trip => renderTrip(trip, true))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  planButton: { marginTop: 14 },
  heading: { color: Theme.colors.text, fontSize: 20, fontWeight: '700', marginTop: 7 },
  tripCard: { gap: 14 },
  tripHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tripIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#EAF0E5', alignItems: 'center', justifyContent: 'center' },
  tripDetails: { flex: 1, gap: 3 },
  city: { color: Theme.colors.text, fontSize: 19, fontWeight: '700' },
  copy: { color: Theme.colors.subtleText, fontSize: 13, lineHeight: 20 },
  progress: { padding: 13, borderRadius: 14, backgroundColor: '#EFF2E9', gap: 9 },
  progressLabel: { color: Theme.colors.primaryDark, fontSize: 13, fontWeight: '600' },
  track: { height: 6, backgroundColor: Theme.colors.border, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: Theme.colors.primary, borderRadius: 3 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 48, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: Theme.colors.borderLight },
  taskText: { flex: 1, color: Theme.colors.text, fontSize: 14, lineHeight: 20 },
  doneText: { color: Theme.colors.subtleText },
  pressed: { opacity: 0.65 },
  delete: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  deleteText: { color: Theme.colors.emergencyDark, fontSize: 13, fontWeight: '600' },
  empty: { gap: 10 },
});
