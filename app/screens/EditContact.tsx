
import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TextInput, Alert } from 'react-native';
import { useNavigation, useRouter, useLocalSearchParams } from 'expo-router';
import { ThemedView } from '@/components/themed-view';
import { ThemedText } from '@/components/themed-text';
import AppButton from '@/components/ui/AppButton';
import { useAppStore, TrustedContact } from '@/src/store/use-app-store';
import { Theme } from '@/constants/theme';

export default function EditContactScreen() {
  const navigation = useNavigation();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { addTrustedContact, updateTrustedContact, trustedContacts } = useAppStore();

  const contactId = typeof params.contactId === 'string' ? params.contactId : null;
  const existingContact = trustedContacts.find(c => c.id === contactId);
  const isEditMode = !!existingContact;
  const [name, setName] = useState(existingContact?.name ?? '');
  const [phone, setPhone] = useState(existingContact?.phone ?? '');

  useEffect(() => {
    navigation.setOptions({ title: isEditMode ? 'Edit Contact' : 'Add New Contact' });
  }, [isEditMode, navigation]);

  const handleSave = () => {
    if (!name.trim() || !/^\+?[0-9 ()-]{7,25}$/.test(phone.trim())) {
      Alert.alert('Validation Error', 'Enter a name and a valid phone number, including the country code.');
      return;
    }

    if (isEditMode && contactId) {
      const updatedContact: TrustedContact = { ...existingContact, id: contactId, name: name.trim(), phone: phone.trim() };
      updateTrustedContact(updatedContact);
    } else {
      const newContact: TrustedContact = {
        id: `contact_${Date.now()}`,
        name: name.trim(),
        phone: phone.trim(),
      };
      addTrustedContact(newContact);
    }

    router.back();
  };

  return (
    <ThemedView style={styles.container}>
      <View style={styles.form}>
        <ThemedText style={styles.label}>Name</ThemedText>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Enter contact's name"
          placeholderTextColor={Theme.colors.subtleText}
        />

        <ThemedText style={styles.label}>Phone Number</ThemedText>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="Enter phone number"
          keyboardType="phone-pad"
          placeholderTextColor={Theme.colors.subtleText}
        />

        <AppButton
          title={isEditMode ? 'Save Changes' : 'Add Contact'}
          onPress={handleSave}
          style={styles.saveButton}
        />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  form: {
    padding: Theme.spacing.md,
  },
  label: {
    fontSize: 16,
    marginBottom: Theme.spacing.sm,
    color: Theme.colors.subtleText,
  },
  input: {
    backgroundColor: Theme.colors.card,
    padding: Theme.spacing.md,
    borderRadius: Theme.radius.md,
    fontSize: 16,
    marginBottom: Theme.spacing.md,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    color: Theme.colors.text,
  },
  saveButton: {
    marginTop: Theme.spacing.md,
  },
});
