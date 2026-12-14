import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { THEME } from '@/src/constants/theme';

function TileTabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <View style={[styles.iconTile, focused && styles.iconTileActive]}>
      <Text style={[styles.iconGlyph, focused && styles.iconGlyphActive]}>{glyph}</Text>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: {
          backgroundColor: THEME.bgElevated,
          borderBottomColor: THEME.border,
          borderBottomWidth: 1,
        },
        headerTitleStyle: {
          color: THEME.text,
          fontWeight: '800',
          fontSize: 17,
        },
        tabBarStyle: {
          backgroundColor: THEME.bgElevated,
          borderTopColor: THEME.border,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 84 : 64,
          paddingTop: 6,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
        },
        tabBarActiveTintColor: THEME.gold,
        tabBarInactiveTintColor: THEME.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '計番計錢',
          headerTitle: 'NEXUS 台牌計番計錢器',
          tabBarIcon: ({ focused }) => <TileTabIcon glyph="算" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: '影相計番',
          headerTitle: '影相自動執牌計番',
          tabBarIcon: ({ focused }) => <TileTabIcon glyph="攝" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="encyclopedia"
        options={{
          title: '番表牌譜',
          headerTitle: 'NEXUS 台牌番表與牌譜圖鑑',
          tabBarIcon: ({ focused }) => <TileTabIcon glyph="譜" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          title: '對局戰績',
          headerTitle: '四家記分與對局牌譜紀錄',
          tabBarIcon: ({ focused }) => <TileTabIcon glyph="局" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconTile: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: THEME.bgCard,
    borderWidth: 1,
    borderColor: THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileActive: {
    backgroundColor: THEME.tileFace,
    borderColor: THEME.gold,
  },
  iconGlyph: {
    fontSize: 14,
    fontWeight: '900',
    color: THEME.textMuted,
  },
  iconGlyphActive: {
    color: THEME.glyphCrimson,
  },
});
