import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { BillEditorForm } from '@/components/BillEditorForm';
import { Screen } from '@/components/ui';
import { billToDraft, useVaultStore } from '@/store/vaultStore';

export default function EditBillScreen() {
  const { billId } = useLocalSearchParams<{ billId: string }>();
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const activeDraft = useVaultStore((s) => s.activeDraft);
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);

  const bill = bills.find((b) => b.id === billId);

  useEffect(() => {
    if (!bill) return;
    if (!activeDraft || activeDraft.id !== bill.id) {
      const billProducts = products.filter((p) => p.billId === bill.id && !p.isDeleted);
      setActiveDraft(billToDraft(bill, billProducts));
    }
  }, [bill, products, activeDraft, setActiveDraft]);

  if (!bill) {
    return (
      <Screen>
        <Text>Bill not found.</Text>
      </Screen>
    );
  }

  return <BillEditorForm title="Edit Bill" isEdit />;
}
