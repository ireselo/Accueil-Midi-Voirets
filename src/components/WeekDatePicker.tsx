import React, { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { stitchTheme } from '../theme/stitchTheme';
import {
  getInitialOpenDate,
  getIsoWeekInfo,
  getMondayOfWeekIso,
  getMonthCalendarGrid,
  getMonthTitleFr,
  getWeekOpenDates,
  parseIsoDateUtc,
  shiftWeekIso,
  toLocalIsoDate,
} from '../utils/dateUtils';

interface WeekDatePickerProps {
  selectedDate: string;
  onSelectDate: (dateIso: string) => void;
  menuDates?: Set<string>;
  closedDates?: Set<string>;
  minDate?: string;
  maxDate?: string;
  limitHintFr?: string;
}

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export const WeekDatePicker: React.FC<WeekDatePickerProps> = ({
  selectedDate,
  onSelectDate,
  menuDates,
  closedDates,
  minDate,
  maxDate,
  limitHintFr,
}) => {
  const [modalVisible, setModalVisible] = useState(false);

  const selectedUtc = useMemo(() => parseIsoDateUtc(selectedDate), [selectedDate]);
  const [viewYear, setViewYear] = useState(selectedUtc.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(selectedUtc.getUTCMonth());

  const todayIso = toLocalIsoDate();
  const initialOpenDate = useMemo(() => getInitialOpenDate(), []);
  const currentWeekMonday = getMondayOfWeekIso(initialOpenDate);
  const selectedWeekMonday = getMondayOfWeekIso(selectedDate);
  const isCurrentWeek = selectedWeekMonday === currentWeekMonday;

  const weekInfo = useMemo(() => getIsoWeekInfo(selectedDate), [selectedDate]);

  // Calcule une date valide dans la semaine cible (respectant minDate / maxDate)
  const findTargetDateInShiftedWeek = (deltaWeeks: number): string | null => {
    const candidate = shiftWeekIso(selectedDate, deltaWeeks);
    const weekDays = getWeekOpenDates(candidate);
    const allowed = weekDays.filter(
      (d) => (!minDate || d.date >= minDate) && (!maxDate || d.date <= maxDate)
    );
    if (allowed.length === 0) return null;
    if (allowed.some((d) => d.date === candidate)) return candidate;
    return deltaWeeks > 0 ? allowed[0].date : allowed[allowed.length - 1].date;
  };

  const prevWeekTarget = findTargetDateInShiftedWeek(-1);
  const nextWeekTarget = findTargetDateInShiftedWeek(1);

  const openModal = () => {
    const d = parseIsoDateUtc(selectedDate);
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
    setModalVisible(true);
  };

  const canGoPrevMonth = useMemo(() => {
    if (!minDate) return true;
    const minD = parseIsoDateUtc(minDate);
    const minMonthKey = minD.getUTCFullYear() * 12 + minD.getUTCMonth();
    return viewYear * 12 + viewMonth > minMonthKey;
  }, [minDate, viewYear, viewMonth]);

  const canGoNextMonth = useMemo(() => {
    if (!maxDate) return true;
    const maxD = parseIsoDateUtc(maxDate);
    const maxMonthKey = maxD.getUTCFullYear() * 12 + maxD.getUTCMonth();
    return viewYear * 12 + viewMonth < maxMonthKey;
  }, [maxDate, viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (!canGoNextMonth) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarWeeks = useMemo(
    () => getMonthCalendarGrid(viewYear, viewMonth, todayIso),
    [viewYear, viewMonth, todayIso]
  );

  const handleJumpToCurrentWeek = () => {
    onSelectDate(initialOpenDate);
    setModalVisible(false);
  };

  return (
    <View style={styles.wrapper}>
      {/* Barre de navigation de la semaine */}
      <View style={styles.weekNavRow}>
        <Pressable
          onPress={() => prevWeekTarget && onSelectDate(prevWeekTarget)}
          disabled={!prevWeekTarget}
          accessibilityLabel="Semaine précédente"
          style={[styles.arrowBtn, !prevWeekTarget && styles.arrowBtnDisabled]}
        >
          <Text style={[styles.arrowBtnText, !prevWeekTarget && styles.arrowBtnTextDisabled]}>
            ◀
          </Text>
        </Pressable>

        <Pressable onPress={openModal} style={styles.weekCenterBtn}>
          <View style={styles.weekTitleLine}>
            <Text style={styles.weekTitle}>Semaine {weekInfo.weekNumber}</Text>
            <Text style={styles.weekRangeChip}>{weekInfo.rangeLabelFr}</Text>
          </View>
          <Text style={styles.weekSubHint}>📅 Appuyer pour choisir une date ou une semaine</Text>
        </Pressable>

        <Pressable
          onPress={() => nextWeekTarget && onSelectDate(nextWeekTarget)}
          disabled={!nextWeekTarget}
          accessibilityLabel="Semaine suivante"
          style={[styles.arrowBtn, !nextWeekTarget && styles.arrowBtnDisabled]}
        >
          <Text style={[styles.arrowBtnText, !nextWeekTarget && styles.arrowBtnTextDisabled]}>
            ▶
          </Text>
        </Pressable>
      </View>

      {/* Actions rapides sous la barre de semaine */}
      <View style={styles.quickBarRow}>
        <View style={styles.seasonTag}>
          <Text style={styles.seasonTagText}>Lun • Mar • Jeu • Ven</Text>
        </View>

        <View style={styles.quickActionsRight}>
          {!isCurrentWeek && (
            <Pressable onPress={handleJumpToCurrentWeek} style={styles.todayChip}>
              <Text style={styles.todayChipText}>Cette semaine</Text>
            </Pressable>
          )}
          <Pressable onPress={openModal} style={styles.calendarChip}>
            <Text style={styles.calendarChipText}>📅 Calendrier</Text>
          </Pressable>
        </View>
      </View>

      {/* Modal Calendrier Mensuel */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setModalVisible(false)}>
          <Pressable
            style={styles.modalCard}
            onPress={(e: { stopPropagation?: () => void }) => e?.stopPropagation?.()}
          >
            {/* En-tête du mois */}
            <View style={styles.modalHeader}>
              <Pressable
                onPress={goPrevMonth}
                disabled={!canGoPrevMonth}
                style={[styles.monthArrowBtn, !canGoPrevMonth && styles.arrowBtnDisabled]}
              >
                <Text
                  style={[
                    styles.arrowBtnText,
                    !canGoPrevMonth && styles.arrowBtnTextDisabled,
                  ]}
                >
                  ◀
                </Text>
              </Pressable>

              <Text style={styles.modalMonthTitle}>
                {getMonthTitleFr(viewYear, viewMonth)}
              </Text>

              <Pressable
                onPress={goNextMonth}
                disabled={!canGoNextMonth}
                style={[styles.monthArrowBtn, !canGoNextMonth && styles.arrowBtnDisabled]}
              >
                <Text
                  style={[
                    styles.arrowBtnText,
                    !canGoNextMonth && styles.arrowBtnTextDisabled,
                  ]}
                >
                  ▶
                </Text>
              </Pressable>
            </View>

            {/* En-têtes des jours de la semaine */}
            <View style={styles.weekdayHeaderRow}>
              {WEEKDAY_HEADERS.map((label, idx) => {
                const isClosedCol = idx === 2 || idx === 5 || idx === 6; // Mer, Sam, Dim
                return (
                  <Text
                    key={label}
                    style={[
                      styles.weekdayHeaderText,
                      isClosedCol && styles.weekdayHeaderClosed,
                    ]}
                  >
                    {label}
                  </Text>
                );
              })}
            </View>

            {/* Grille des jours */}
            <View style={styles.calendarGrid}>
              {calendarWeeks.map((week, rowIdx) => (
                <View key={rowIdx} style={styles.calendarRow}>
                  {week.map((cell) => {
                    const isSelected = cell.date === selectedDate;
                    const outOfRange =
                      (minDate && cell.date < minDate) ||
                      (maxDate && cell.date > maxDate);
                    const isSelectable = cell.isOpenDay && !outOfRange;
                    const hasMenu = Boolean(menuDates?.has(cell.date));
                    const isClosed = Boolean(closedDates?.has(cell.date));

                    return (
                      <Pressable
                        key={cell.date}
                        disabled={!isSelectable}
                        onPress={() => {
                          onSelectDate(cell.date);
                          setModalVisible(false);
                        }}
                        style={[
                          styles.dayCell,
                          !cell.inCurrentMonth && styles.dayCellOutside,
                          !isSelectable && styles.dayCellDisabled,
                          isClosed && !isSelected && styles.dayCellClosed,
                          cell.isToday && !isSelected && styles.dayCellToday,
                          isSelected && styles.dayCellSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayCellText,
                            !cell.inCurrentMonth && styles.dayCellTextOutside,
                            !isSelectable && styles.dayCellTextDisabled,
                            isClosed && !isSelected && { color: stitchTheme.colors.danger },
                            isSelected && styles.dayCellTextSelected,
                          ]}
                        >
                          {cell.dayNum}
                        </Text>
                        <View
                          style={[
                            styles.menuIndicatorDot,
                            !hasMenu && !isClosed && { opacity: 0 },
                            isClosed && { backgroundColor: stitchTheme.colors.danger },
                            isSelected && { backgroundColor: '#FFFFFF' },
                          ]}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            {/* Légende */}
            <View style={styles.legendRow}>
              <View style={styles.legendItem}>
                <View style={styles.legendDotGreen} />
                <Text style={styles.legendText}>Menu</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDotGreen, { backgroundColor: stitchTheme.colors.danger }]} />
                <Text style={styles.legendText}>Annulé</Text>
              </View>
              <Text style={styles.legendText}>Fermé : Mer, Sam, Dim</Text>
            </View>

            {limitHintFr && (
              <View style={styles.limitHintBox}>
                <Text style={styles.limitHintText}>ℹ️ {limitHintFr}</Text>
              </View>
            )}

            {/* Boutons du bas */}
            <View style={styles.modalFooter}>
              <Pressable onPress={handleJumpToCurrentWeek} style={styles.modalSecondaryBtn}>
                <Text style={styles.modalSecondaryBtnText}>Cette semaine</Text>
              </Pressable>
              <Pressable
                onPress={() => setModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Text style={styles.modalCloseBtnText}>Fermer</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  weekNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  arrowBtn: {
    width: 36,
    height: 36,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowBtnDisabled: {
    opacity: 0.35,
  },
  arrowBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  arrowBtnTextDisabled: {
    color: stitchTheme.colors.textMuted,
  },
  weekCenterBtn: {
    flex: 1,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    borderRadius: stitchTheme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
  },
  weekTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  weekTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  weekRangeChip: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.primary,
  },
  weekSubHint: {
    fontSize: 10,
    color: stitchTheme.colors.textMuted,
    marginTop: 1,
  },
  quickBarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  seasonTag: {
    backgroundColor: stitchTheme.colors.accentLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: stitchTheme.radius.pill,
  },
  seasonTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.accentDark,
  },
  quickActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  todayChip: {
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: stitchTheme.colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  todayChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.primaryDark,
  },
  calendarChip: {
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  calendarChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: stitchTheme.radius.sm,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalMonthTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  weekdayHeaderRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.textSecondary,
  },
  weekdayHeaderClosed: {
    color: stitchTheme.colors.textMuted,
    opacity: 0.6,
  },
  calendarGrid: {
    gap: 4,
  },
  calendarRow: {
    flexDirection: 'row',
    gap: 4,
  },
  dayCell: {
    flex: 1,
    height: 40,
    borderRadius: stitchTheme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchTheme.colors.primarySoft,
  },
  dayCellOutside: {
    opacity: 0.45,
  },
  dayCellDisabled: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
  },
  dayCellClosed: {
    backgroundColor: stitchTheme.colors.dangerLight,
  },
  dayCellToday: {
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.primary,
  },
  dayCellSelected: {
    backgroundColor: stitchTheme.colors.primary,
  },
  dayCellText: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
  },
  dayCellTextOutside: {
    color: stitchTheme.colors.textMuted,
  },
  dayCellTextDisabled: {
    color: stitchTheme.colors.textMuted,
    fontWeight: '500',
  },
  dayCellTextSelected: {
    color: '#FFFFFF',
    fontWeight: '900',
  },
  menuIndicatorDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: stitchTheme.colors.primary,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.border,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDotGreen: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: stitchTheme.colors.primary,
  },
  legendText: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    fontWeight: '600',
  },
  limitHintBox: {
    marginTop: 8,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.sm,
  },
  limitHintText: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    fontWeight: '600',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 14,
  },
  modalSecondaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: stitchTheme.colors.primaryLight,
  },
  modalSecondaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.primaryDark,
  },
  modalCloseBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.textPrimary,
  },
  modalCloseBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
