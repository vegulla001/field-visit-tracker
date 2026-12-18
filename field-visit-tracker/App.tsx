import React, { useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, BackHandler, FlatList, KeyboardAvoidingView,
  Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useVisits } from './src/useVisits';
import { outcomes, type Outcome, type Visit, type VisitInput } from './src/visit';
import type { DemoMode } from './src/mockApi';

const colors = {
  bg: '#F4F6F3', card: '#FFFFFF', ink: '#172E29', muted: '#576B64',
  border: '#DBE3DD', green: '#17634D', lightGreen: '#E2F2EA', amber: '#8A520C',
  lightAmber: '#FFF0D8', red: '#9D302B', lightRed: '#FCE7E3',
};
const fmtTime = (time: number) => new Date(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const fmtDate = () => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

function Button({ title, onPress, disabled = false }: {
  title: string; onPress: () => void; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.button, disabled && s.disabled, pressed && { opacity: 0.8 }]}>
    <Text style={s.buttonText}>{title}</Text>
  </Pressable>;
}

const badges = {
  pending: { label: 'Pending', fg: colors.amber, bg: colors.lightAmber },
  syncing: { label: 'Syncing…', fg: colors.green, bg: colors.lightGreen },
  failed: { label: 'Retry queued', fg: colors.red, bg: colors.lightRed },
  synced: { label: 'Synced', fg: colors.green, bg: colors.lightGreen },
};

function VisitCard({ visit, retry, canSync }: { visit: Visit; retry: () => void; canSync: boolean }) {
  const badge = badges[visit.status];
  const wait = Math.max(0, Math.ceil((visit.nextRetryAt - Date.now()) / 1000));
  return <View style={s.card}>
    <View style={s.row}>
      <View style={s.flex}>
        <Text style={s.shop}>{visit.shopName}</Text>
        <Text style={s.muted}>{fmtTime(visit.createdAt)}</Text>
      </View>
      <View style={[s.badge, { backgroundColor: badge.bg }]}><Text style={[s.badgeText, { color: badge.fg }]}>{badge.label}</Text></View>
    </View>
    <Text style={s.outcome}>{visit.outcome}</Text>
    {!!visit.note && <Text style={s.note}>{visit.note}</Text>}
    {visit.status === 'failed' && <Text style={s.errorSmall}>{visit.lastError} · {canSync ? (wait ? `Retry in ${wait}s` : 'Retry due') : 'Waiting for connection'}</Text>}
    {visit.status === 'pending' && <Text style={s.muted}>Saved on this device</Text>}
    {visit.status === 'synced' && visit.syncedAt !== null && <Text style={s.muted}>Synced at {fmtTime(visit.syncedAt)}</Text>}
    {(visit.status === 'failed' || visit.status === 'pending') && <Pressable accessibilityRole="button" onPress={retry} style={s.retry}><Text style={s.link}>Retry now</Text></Pressable>}
  </View>;
}

function TodayScreen({ model, onNew }: { model: ReturnType<typeof useVisits>; onNew: () => void }) {
  const { visits, pending, online, mode, changeMode, retry, error } = model;
  const connected = online && mode !== 'offline';
  const synced = visits.filter(v => v.status === 'synced').length;
  const modes: { value: DemoMode; label: string }[] = [
    { value: 'normal', label: 'Normal' }, { value: 'offline', label: 'Offline' }, { value: 'fail', label: 'API failure' },
  ];
  return <View style={s.flex}>
    <FlatList
      data={visits}
      keyExtractor={v => v.id}
      contentContainerStyle={s.listContent}
      renderItem={({ item }) => <VisitCard visit={item} retry={() => void retry(item.id)} canSync={connected} />}
      ListHeaderComponent={<View style={s.header}>
        <Text style={s.eyebrow}>FIELD VISITS</Text>
        <Text style={s.heading}>Today's visits</Text>
        <Text style={s.date}>{fmtDate()}</Text>
        <View style={[s.network, !connected && s.networkOffline]}>
          <View style={[s.dot, { backgroundColor: connected ? colors.green : colors.amber }]} />
          <View style={s.flex}>
            <Text style={s.networkTitle}>{connected ? 'Connected' : 'Offline'}</Text>
            <Text style={s.muted}>{connected ? (mode === 'fail' ? 'Mock service is unavailable' : 'Sync runs automatically') : 'Visits stay safe on this device'}</Text>
          </View>
        </View>
        <View style={s.metrics}>
          <View style={s.metric}><Text style={s.metricValue}>{visits.length}</Text><Text style={s.muted}>Today</Text></View>
          <View style={s.metric}><Text style={s.metricValue}>{synced}</Text><Text style={s.muted}>Synced today</Text></View>
          <View style={s.metric}><Text style={s.metricValue}>{pending}</Text><Text style={s.muted}>To sync (all)</Text></View>
        </View>
        <View style={s.demo}>
          <Text style={s.label}>Demo connection</Text>
          <View style={s.segment}>
            {modes.map(item => <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: mode === item.value }}
              style={[s.segmentItem, mode === item.value && s.segmentActive]} onPress={() => changeMode(item.value)}>
              <Text style={[s.segmentText, mode === item.value && s.segmentTextActive]}>{item.label}</Text>
            </Pressable>)}
          </View>
          <Text style={s.helper}>Normal mode fails the first attempt, then retries automatically.</Text>
        </View>
        {!!error && <Text accessibilityRole="alert" style={s.errorSmall}>{error}</Text>}
        <View style={s.row}><Text style={s.section}>Visit log</Text>{pending > 0 && <Pressable accessibilityRole="button" onPress={() => void retry()} style={s.retry}><Text style={s.link}>Retry all</Text></Pressable>}</View>
      </View>}
      ListEmptyComponent={<View style={s.empty}>
        <Text style={s.emptyTitle}>No visits yet</Text><Text style={[s.muted, { textAlign: 'center' }]}>Log your first shop visit. You don't need signal to get started.</Text>
      </View>}
    />
    <View style={s.footer}><Button title="+  Log a visit" onPress={onNew}/></View>
  </View>;
}

function LogScreen({ onSave, onBack }: { onSave: (input: VisitInput) => Promise<void>; onBack: () => void }) {
  const [shopName, setShopName] = useState('');
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const back = () => {
    if (lock.current) return;
    if (shopName.trim() || note.trim() || outcome) {
      Alert.alert('Discard draft?', 'This visit has not been saved.', [
        { text: 'Keep editing', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: onBack },
      ]);
    } else onBack();
  };
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { back(); return true; });
    return () => sub.remove();
  });
  async function submit() {
    if (lock.current) return;
    if (!shopName.trim() || !outcome) { setError('Enter a shop name and select an outcome.'); return; }
    lock.current = true;
    setSaving(true);
    setError('');
    try { await onSave({ shopName, outcome, note }); onBack(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to save visit.'); }
    finally { lock.current = false; setSaving(false); }
  }
  return <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <Pressable accessibilityRole="button" onPress={back} style={s.back}><Text style={s.link}>‹  Today's visits</Text></Pressable>
      <Text style={s.heading}>Log a visit</Text>
      <Text style={s.date}>Record what happened at the shop.</Text>
      <Text style={s.label}>Shop name *</Text>
      <TextInput accessibilityLabel="Shop name" editable={!saving} value={shopName} onChangeText={setShopName} maxLength={100}
        placeholder="e.g. Green Corner Stores" placeholderTextColor="#87958F" style={s.input} autoCapitalize="words"/>
      <Text style={s.label}>Outcome *</Text>
      <View style={s.options}>
        {outcomes.map(item => <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: outcome === item, disabled: saving }}
          disabled={saving} onPress={() => setOutcome(item)} style={[s.option, outcome === item && s.optionSelected]}>
          <View style={[s.radio, outcome === item && s.radioSelected]}>{outcome === item && <View style={s.radioInner}/>}</View>
          <Text style={s.optionLabel}>{item}</Text>
        </Pressable>)}
      </View>
      <View style={s.row}><Text style={s.label}>Note (optional)</Text><Text style={s.helper}>{note.length}/500</Text></View>
      <TextInput accessibilityLabel="Visit note" editable={!saving} multiline value={note} onChangeText={setNote}
        maxLength={500} placeholder="Any follow-up or important details…" placeholderTextColor="#87958F" style={[s.input,s.noteInput]}/>
      {!!error && <Text accessibilityRole="alert" style={s.errorSmall}>{error}</Text>}
      <View style={s.saveInfo}><Text style={s.networkTitle}>Saved on your phone first</Text><Text style={s.muted}>No connection is required to save your visit.</Text></View>
      <Button title={saving ? 'Saving…' : 'Save visit'} disabled={saving} onPress={() => void submit()}/>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function Tracker() {
  const model = useVisits();
  const [screen, setScreen] = useState<'today' | 'log'>('today');
  return <SafeAreaView style={s.safe} edges={['top', 'bottom', 'left', 'right']}>
    <StatusBar barStyle="dark-content"/>
    {!model.ready ? <View style={s.loading}>
      {model.error ? <><Text style={s.emptyTitle}>Could not open storage</Text><Text style={s.errorSmall}>{model.error}</Text><Button title="Try again" onPress={model.reload}/></> :
        <><ActivityIndicator color={colors.green} size="large"/><Text style={s.muted}>Opening your visits…</Text></>}
    </View> : screen === 'today' ? <TodayScreen model={model} onNew={() => setScreen('log')}/> :
      <LogScreen onSave={model.save} onBack={() => setScreen('today')}/>}
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><Tracker/></SafeAreaProvider>;
}

const s=StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.bg},flex:{flex:1},loading:{flex:1,justifyContent:'center',alignItems:'center',padding:24,gap:14},
  listContent:{padding:20,paddingBottom:12,gap:12},header:{gap:12},eyebrow:{fontSize:12,fontWeight:'700',letterSpacing:2,color:colors.green},
  heading:{fontSize:34,fontWeight:'800',letterSpacing:-1,color:colors.ink},date:{fontSize:15,color:colors.muted,marginTop:-5},
  network:{backgroundColor:colors.lightGreen,padding:12,borderRadius:14,flexDirection:'row',alignItems:'center',gap:10},
  networkOffline:{backgroundColor:colors.lightAmber},dot:{width:10,height:10,borderRadius:5},networkTitle:{fontSize:15,fontWeight:'700',color:colors.ink},
  muted:{fontSize:13,color:colors.muted,lineHeight:19},metrics:{flexDirection:'row',gap:8},
  metric:{flex:1,backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,borderRadius:14,padding:12},
  metricValue:{fontSize:28,fontWeight:'800',color:colors.ink},demo:{gap:8},label:{fontSize:15,fontWeight:'700',color:colors.ink},
  segment:{flexDirection:'row',backgroundColor:'#E5EBE5',borderRadius:12,padding:3,gap:3},
  segmentItem:{flex:1,paddingVertical:10,alignItems:'center',borderRadius:9},segmentActive:{backgroundColor:colors.green},
  segmentText:{fontSize:13,fontWeight:'600',color:colors.muted},segmentTextActive:{color:'#FFF'},helper:{fontSize:12,color:colors.muted,lineHeight:17},
  section:{fontSize:19,fontWeight:'800',color:colors.ink},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  card:{backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,padding:16,borderRadius:16,gap:8},
  shop:{fontSize:18,fontWeight:'700',color:colors.ink},badge:{borderRadius:20,paddingVertical:5,paddingHorizontal:10},badgeText:{fontSize:12,fontWeight:'700'},
  outcome:{fontSize:14,fontWeight:'700',color:colors.green},note:{fontSize:15,color:colors.ink,lineHeight:21},
  errorSmall:{fontSize:13,color:colors.red,lineHeight:19},retry:{paddingVertical:8,alignSelf:'flex-start'},link:{fontSize:15,fontWeight:'700',color:colors.green},
  empty:{borderWidth:1,borderColor:colors.border,borderStyle:'dashed',borderRadius:16,padding:28,alignItems:'center',gap:8},
  emptyTitle:{fontSize:18,fontWeight:'700',color:colors.ink},footer:{paddingHorizontal:20,paddingTop:12,paddingBottom:12,borderTopWidth:1,borderColor:colors.border},
  button:{backgroundColor:colors.green,paddingVertical:16,paddingHorizontal:18,borderRadius:14,alignItems:'center'},
  buttonText:{color:'#FFF',fontSize:16,fontWeight:'700'},
  disabled:{opacity:0.5},
  form:{padding:20,gap:14},back:{alignSelf:'flex-start',paddingVertical:8},input:{backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,borderRadius:12,color:colors.ink,padding:14,fontSize:16},
  options:{gap:8},option:{flexDirection:'row',alignItems:'center',gap:12,padding:14,backgroundColor:colors.card,borderWidth:1,borderColor:colors.border,borderRadius:12},
  optionSelected:{backgroundColor:colors.lightGreen,borderColor:colors.green},radio:{width:20,height:20,borderRadius:10,borderWidth:2,borderColor:'#91A49A',alignItems:'center',justifyContent:'center'},
  radioSelected:{borderColor:colors.green},radioInner:{width:10,height:10,borderRadius:5,backgroundColor:colors.green},optionLabel:{fontSize:15,color:colors.ink,fontWeight:'600'},
  noteInput:{minHeight:100,textAlignVertical:'top'},saveInfo:{backgroundColor:colors.lightGreen,borderRadius:12,padding:12,gap:4},
});
