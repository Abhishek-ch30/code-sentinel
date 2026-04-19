import React from 'react';
import { Page, Text, View, Document, StyleSheet, Font } from '@react-pdf/renderer';

const styles = StyleSheet.create({
  page: {
    padding: 60,
    backgroundColor: '#ffffff',
    fontFamily: 'Helvetica',
  },
  header: {
    borderBottomWidth: 4,
    borderBottomColor: '#000000',
    paddingBottom: 20,
    marginBottom: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  headerLeft: {
    flexDirection: 'column',
  },
  headerLabel: {
    backgroundColor: '#000000',
    color: '#ffffff',
    fontSize: 8,
    padding: '4 8',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    letterSpacing: -1,
    textTransform: 'uppercase',
  },
  docCode: {
    fontSize: 9,
    fontFamily: 'Courier',
    textAlign: 'right',
  },
  confidential: {
    color: '#dc2626',
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 4,
  },
  missionSection: {
    flexDirection: 'row',
    gap: 30,
    marginBottom: 40,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    paddingBottom: 30,
  },
  missionText: {
    flex: 1,
  },
  missionTitle: {
    fontSize: 10,
    color: '#94a3b8',
    letterSpacing: 4,
    textTransform: 'uppercase',
    marginBottom: 10,
    fontWeight: 'bold',
  },
  repoName: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  statsBox: {
    width: 180,
    backgroundColor: '#f8fafc',
    padding: 15,
    borderTopWidth: 2,
    borderTopColor: '#000000',
  },
  statItem: {
    marginBottom: 10,
  },
  statLabel: {
    fontSize: 8,
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
    fontWeight: 'bold',
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  dossierContent: {
    fontSize: 10,
    lineHeight: 1.6,
    color: '#334155',
  },
  heading1: {
    fontSize: 18,
    fontWeight: 'bold',
    textTransform: 'uppercase',
    borderBottomWidth: 1,
    borderBottomColor: '#000000',
    paddingBottom: 4,
    marginTop: 25,
    marginBottom: 15,
  },
  heading2: {
    fontSize: 13,
    fontWeight: 'bold',
    marginTop: 20,
    marginBottom: 8,
    color: '#0f172a',
    textTransform: 'uppercase',
  },
  paragraph: {
    marginBottom: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  boldText: {
    fontWeight: 'bold',
    color: '#000000',
  },
  listItem: {
    flexDirection: 'row',
    marginBottom: 5,
    paddingLeft: 10,
  },
  listBullet: {
    width: 10,
    fontSize: 10,
  },
  listContent: {
    flex: 1,
  },
  agentBlock: {
    backgroundColor: '#0f172a',
    color: '#f8fafc',
    padding: 20,
    marginVertical: 20,
    borderRadius: 4,
    fontFamily: 'Courier',
    fontSize: 9,
    lineHeight: 1.4,
  },
  footer: {
    position: 'absolute',
    bottom: 30,
    left: 60,
    right: 60,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    paddingTop: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: 2,
  }
});

interface Props {
  dossier: string;
  scan: any;
  nodes: any[];
}

const DossierPDF = ({ dossier, scan, nodes }: Props) => {
  const date = new Date().toLocaleDateString('en-US', { 
    year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' 
  });

  // Advanced Markdown-to-PDF Parser
  const parseLine = (line: string, i: number) => {
    const trimmed = line.trim();
    if (!trimmed) return <View key={i} style={{ height: 6 }} />;

    // Headings
    if (line.startsWith('# ')) {
      return <Text key={i} style={styles.heading1}>{line.replace('# ', '').toUpperCase()}</Text>;
    }
    if (line.startsWith('## ')) {
      return <Text key={i} style={styles.heading2}>{line.replace('## ', '').toUpperCase()}</Text>;
    }

    // Lists
    if (line.startsWith('* ') || line.startsWith('- ')) {
      return (
        <View key={i} style={styles.listItem}>
          <Text style={styles.listBullet}>•</Text>
          <View style={styles.listContent}>{parseInline(line.slice(2))}</View>
        </View>
      );
    }

    // Agent Protocols (Code Blocks or Structured blocks)
    // We treat anything that looks like a protocol block specially
    if (trimmed.startsWith('PROTOCOL:') || trimmed.startsWith('AGENT_INGESTION:')) {
      return (
        <View key={i} style={styles.agentBlock}>
           <Text style={{ fontWeight: 700, marginBottom: 5 }}>{trimmed}</Text>
        </View>
      );
    }

    // Default Paragraph with Bolding support
    return <View key={i} style={styles.paragraph}>{parseInline(line)}</View>;
  };

  // Basic Bold parser (**text**)
  const parseInline = (text: string) => {
    const parts = text.split(/(\*\*.*?\*\*)/g);
    return (
      <Text>
        {parts.map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return <Text key={i} style={styles.boldText}>{part.slice(2, -2)}</Text>;
          }
          return <Text key={i}>{part}</Text>;
        })}
      </Text>
    );
  };

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Text style={styles.headerLabel}>Engineering Dossier // PRD v3.0</Text>
            <Text style={styles.title}>Project Manifest</Text>
          </View>
          <View>
            <Text style={styles.docCode}>REF: AEG-{scan?.id?.slice(0, 8).toUpperCase() || 'CORE'}</Text>
            <Text style={styles.docCode}>{date}</Text>
            <Text style={styles.confidential}>STATUS: INTERNAL_ENGINEERING</Text>
          </View>
        </View>

        {/* Profile */}
        <View style={styles.missionSection}>
          <View style={styles.missionText}>
            <Text style={styles.missionTitle}>Mission Briefing</Text>
            <Text style={styles.repoName}>{scan?.repo_name || 'Loading...'}</Text>
            <Text style={{ fontSize: 9, color: '#64748b', lineHeight: 1.4 }}>
              This document serves as the primary technical specification and security audit of the analyzed codebase. 
              Generated by Aegis Necromancer Intelligence.
            </Text>
          </View>
          <View style={styles.statsBox}>
            <View style={styles.statItem}>
              <Text style={styles.statLabel}>Health Score</Text>
              <Text style={styles.statValue}>{scan?.health_score}/100</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 20 }}>
               <View>
                 <Text style={styles.statLabel}>Threats</Text>
                 <Text style={[styles.statValue, { color: '#dc2626' }]}>{scan?.total_threats}</Text>
               </View>
               <View>
                 <Text style={styles.statLabel}>Complexity</Text>
                 <Text style={styles.statValue}>{scan?.total_complexity}</Text>
               </View>
            </View>
          </View>
        </View>

        {/* Dynamic PRD Content */}
        <View style={styles.dossierContent}>
          {dossier.split('\n').map((line, i) => parseLine(line, i))}
        </View>

        {/* Footer */}
        <View style={styles.footer} fixed>
          <Text>Aegis Sovereign Node v3 // Verification Level: ABSOLUTE</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
};

export default DossierPDF;
