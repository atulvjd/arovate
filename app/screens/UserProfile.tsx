import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import { Collapsible } from '../../components/ui/collapsible';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';

function Field({ label, value, onChange, phone, multiline }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  phone?: boolean;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, multiline && styles.multiline]}
        value={value}
        onChangeText={onChange}
        keyboardType={phone ? 'phone-pad' : 'default'}
        multiline={multiline}
      />
    </View>
  );
}

export default function UserProfileScreen() {
  const router = useRouter();
  const { userProfile, updateUserProfile, updateFamilyContact, removeFamilyContact } = useAppStore();
  const { medicalInfo } = userProfile;
  const savedFamily = userProfile.familyContacts
    .map((contact, index) => ({ contact, index }))
    .filter(({ contact }) => Object.entries(contact).some(([key, value]) =>
      key !== 'relationship' && typeof value === 'string' && value.trim(),
    ));

  return (
    <Screen scrollable contentStyle={styles.content}>
      <Text style={styles.description}>Changes save on this device as you type.</Text>
      <Card style={styles.card}>
        <Field label="Name" value={userProfile.name} onChange={name => updateUserProfile({ name })} />
        <Field label="Phone" phone value={userProfile.phone} onChange={phone => updateUserProfile({ phone })} />
      </Card>
      <Collapsible title="Accommodation">
        <View style={styles.card}>
          <Field label="Accommodation name" value={userProfile.currentHotel} onChange={currentHotel => updateUserProfile({ currentHotel })} />
          <Field label="Address" multiline value={userProfile.hotelAddress} onChange={hotelAddress => updateUserProfile({ hotelAddress })} />
          <Field label="Accommodation phone" phone value={userProfile.hotelPhone} onChange={hotelPhone => updateUserProfile({ hotelPhone })} />
        </View>
      </Collapsible>
      <Collapsible title="Emergency medical details">
        <View style={styles.card}>
          <Text style={styles.description}>Optional. These details appear in your emergency card when you choose to show it.</Text>
          <Field label="Blood type, if known" value={medicalInfo.bloodType} onChange={bloodType => updateUserProfile({ medicalInfo: { bloodType } })} />
          <Field label="Allergies" multiline value={medicalInfo.allergies} onChange={allergies => updateUserProfile({ medicalInfo: { allergies } })} />
          <Field label="Medications" multiline value={medicalInfo.medications} onChange={medications => updateUserProfile({ medicalInfo: { medications } })} />
          <Field label="Medical conditions" multiline value={medicalInfo.medicalConditions} onChange={medicalConditions => updateUserProfile({ medicalInfo: { medicalConditions } })} />
        </View>
      </Collapsible>
      <Collapsible title="Embassy and insurance assistance">
        <View style={styles.card}>
          <Field label="Embassy name" value={userProfile.embassyName} onChange={embassyName => updateUserProfile({ embassyName })} />
          <Field label="Embassy phone" phone value={userProfile.embassyPhone} onChange={embassyPhone => updateUserProfile({ embassyPhone })} />
          <Field label="Insurance assistance phone" phone value={userProfile.insuranceEmergencyNumber} onChange={insuranceEmergencyNumber => updateUserProfile({ insuranceEmergencyNumber })} />
        </View>
      </Collapsible>
      {savedFamily.length > 0 && (
        <Collapsible title="Saved family contacts">
          <View style={styles.card}>
            {savedFamily.map(({ contact, index }) => (
              <View key={index} style={styles.card}>
                <Field label="Contact name" value={contact.name} onChange={name => updateFamilyContact(index, { name })} />
                <Field label="Contact phone" phone value={contact.phone} onChange={phone => updateFamilyContact(index, { phone })} />
                <AppButton title="Remove family contact" variant="ghost" onPress={() => Alert.alert(
                  'Remove family contact?',
                  'This removes the contact from this device.',
                  [
                    { text: 'Keep contact', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => removeFamilyContact(index) },
                  ],
                )} />
              </View>
            ))}
          </View>
        </Collapsible>
      )}
      <AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 14 },
  card: { gap: 14 },
  field: { gap: 6 },
  label: { color: Theme.colors.text, fontSize: 14, fontWeight: '600' },
  description: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 21, paddingTop: 8 },
  input: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: Theme.colors.border, color: Theme.colors.text, backgroundColor: Theme.colors.background },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
});
