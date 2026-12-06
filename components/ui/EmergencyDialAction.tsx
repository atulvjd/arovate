import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Theme } from '../../constants/theme';
import { errorMessage } from '../../src/lib/api';
import { INDIA_EMERGENCY_NUMBER, IPHONE_SOS_GUIDE, localEmergencyNumber } from '../../src/lib/emergency-dialing';
import { callNumber } from '../../src/lib/safety-actions';
import { useAppStore } from '../../src/store/use-app-store';
import AppButton from './AppButton';

export default function EmergencyDialAction({ showGuide = false }: { showGuide?: boolean }) {
  const router = useRouter();
  const destination = useAppStore(state => state.emergencyDestination);
  const savedNumber = localEmergencyNumber(destination?.number ?? '');
  const dial = (number: string) => {
    void callNumber(number).catch(error => Alert.alert('Could not open the dialer', errorMessage(error)));
  };

  return (
    <View style={styles.actions}>
      {savedNumber && destination ? (
        <>
          <Text style={styles.copy}>Saved destination: {destination.name}</Text>
          <AppButton
            title={`Call ${savedNumber}`}
            icon={<Ionicons name="call-outline" size={23} color={Theme.colors.white} />}
            style={styles.call}
            onPress={() => dial(savedNumber)}
          />
        </>
      ) : (
        <>
          <Text style={styles.copy}>Use the emergency number for the country you’re in.</Text>
          <AppButton
            title="In India? Call 112"
            icon={<Ionicons name="call-outline" size={23} color={Theme.colors.white} />}
            style={styles.call}
            onPress={() => dial(INDIA_EMERGENCY_NUMBER)}
          />
        </>
      )}
      <AppButton title={destination ? 'Change emergency destination' : 'Set emergency destination'} variant="ghost" onPress={() => router.push('/screens/Settings')} />
      {showGuide && Platform.OS === 'ios' && (
        <>
          <Text style={styles.copy}>On a locked iPhone, tap Emergency on the passcode screen to dial the local number.</Text>
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() => { void Linking.openURL(IPHONE_SOS_GUIDE).catch(error => Alert.alert('Could not open the guide', errorMessage(error))); }}
          >Apple’s Emergency SOS guide</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 10 },
  call: { backgroundColor: Theme.colors.emergencyDark, minHeight: 60 },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 21 },
  link: { color: Theme.colors.primary, fontWeight: '600', paddingVertical: 10 },
});
