import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { Stack } from 'expo-router';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useCheckInNotifications } from '../src/hooks/use-checkin-notifications';
import { useSOSSync } from '../src/hooks/use-sos-sync';
import { useArrivalReminders } from '../src/hooks/use-arrival-reminders';
import { useJourneyGeofence } from '../src/hooks/use-journey-geofence';
import { Theme } from '../constants/theme';

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'Roboto-Regular': require('../assets/fonts/Roboto-Regular.ttf'),
    'Roboto-Bold': require('../assets/fonts/Roboto-Bold.ttf'),
  });

  useCheckInNotifications(fontsLoaded || !!fontError);
  useSOSSync();
  useJourneyGeofence();
  useArrivalReminders();

  if (!fontsLoaded && !fontError) {
    return null; // Or a loading screen
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: Theme.colors.background }, headerTintColor: Theme.colors.text, headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="screens/ItineraryAlerts" options={{ title: 'Arrival alerts' }} />
        <Stack.Screen name="screens/UserProfile" options={{ title: 'Personal details' }} />
        <Stack.Screen name="screens/Practice" options={{ title: 'Practice' }} />
        <Stack.Screen name="screens/Privacy" options={{ title: 'Privacy and help' }} />
        <Stack.Screen name="screens/Support" options={{ title: 'App support' }} />
        <Stack.Screen name="screens/Settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="screens/Account" options={{ title: 'Account & backup' }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="screens/Permissions" options={{ headerShown: false }} />
        <Stack.Screen
          name="screens/PlanTrip"
          options={{
            headerShown: true,
            headerTitle: 'Plan a New Trip',
            headerStyle: { backgroundColor: Theme.colors.background },
            headerTitleStyle: {
              fontFamily: Theme.font.family.sansBold,
              color: Theme.colors.text,
            },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen name="screens/SOSScreen" options={{ headerShown: false }} />
        <Stack.Screen
          name="screens/ReportIncident"
          options={{
            headerShown: true,
            headerTitle: 'Report an Incident',
            headerStyle: { backgroundColor: Theme.colors.background },
            headerTitleStyle: {
              fontFamily: Theme.font.family.sansBold,
              color: Theme.colors.text,
            },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="screens/TravelRoutes"
          options={{
            headerShown: true,
            headerTitle: 'Directions',
            headerStyle: { backgroundColor: Theme.colors.background },
            headerTitleStyle: {
              fontFamily: Theme.font.family.sansBold,
              color: Theme.colors.text,
            },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="screens/Reports"
          options={{
            headerShown: true,
            headerTitle: 'Your reports',
            headerStyle: { backgroundColor: Theme.colors.background },
            headerTitleStyle: {
              fontFamily: Theme.font.family.sansBold,
              color: Theme.colors.text,
            },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="screens/Trips"
          options={{
            headerShown: true,
            headerTitle: 'Your trips',
            headerStyle: { backgroundColor: Theme.colors.background },
            headerTitleStyle: {
              fontFamily: Theme.font.family.sansBold,
              color: Theme.colors.text,
            },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen name="tabs" options={{ headerShown: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
