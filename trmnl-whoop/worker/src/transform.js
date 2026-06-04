const SPORT_NAMES = {
  0: "Activity",
  1: "Running",
  16: "Cycling",
  44: "Weightlifting",
  45: "CrossFit",
  46: "Rowing",
  47: "Swimming",
  63: "HIIT",
  71: "Yoga",
  96: "Walking",
  "-1": "Other",
};

function recoveryLevel(score) {
  if (score === null || score === undefined) return "N/A";
  if (score >= 67) return "GREEN";
  if (score >= 34) return "YELLOW";
  return "RED";
}

function strainLevel(strain) {
  if (strain === null || strain === undefined) return "N/A";
  if (strain >= 18) return "MAX";
  if (strain >= 14) return "HIGH";
  if (strain >= 10) return "MED";
  return "LOW";
}

function msTohours(ms) {
  if (ms == null) return null;
  return parseFloat((ms / 3_600_000).toFixed(1));
}

function round(val, dec = 0) {
  if (val == null) return null;
  return parseFloat(val.toFixed(dec));
}

function scored(record) {
  return record?.score_state === "SCORED" ? record.score : null;
}

function firstRecord(apiResponse) {
  return apiResponse?.records?.[0] ?? null;
}

export function buildMergeVariables(data) {
  const recoveryRecord = firstRecord(data.recovery);
  const sleepRecord = firstRecord(data.sleep);
  const workoutRecord = firstRecord(data.workout);
  const cycleRecord = firstRecord(data.cycle);

  const rs = scored(recoveryRecord);
  const ss = scored(sleepRecord);
  const ws = scored(workoutRecord);
  const cs = scored(cycleRecord);

  // Recovery
  const recoveryScore = rs ? Math.round(rs.recovery_score) : null;
  const hrv = rs ? Math.round(rs.hrv_rmssd_milli) : null;
  const rhr = rs ? Math.round(rs.resting_heart_rate) : null;
  const spo2 = rs ? Math.round(rs.spo2_percentage) : null;
  const skinTempC = rs ? round(rs.skin_temp_celsius, 1) : null;
  const skinTempF = skinTempC != null ? round(skinTempC * 9 / 5 + 32, 1) : null;

  // Sleep
  const stages = ss?.stage_summary ?? null;
  const sleepPerformance = ss ? Math.round(ss.sleep_performance_percentage) : null;
  const sleepEfficiency = ss ? Math.round(ss.sleep_efficiency_percentage) : null;
  const sleepConsistency = ss ? Math.round(ss.sleep_consistency_percentage) : null;
  const sleepDurationHours = stages ? msTohours(stages.total_in_bed_time_milli) : null;
  const sleepRemHours = stages ? msTohours(stages.total_rem_sleep_time_milli) : null;
  const sleepDeepHours = stages ? msTohours(stages.total_slow_wave_sleep_time_milli) : null;
  const sleepCycles = stages?.sleep_cycle_count ?? null;
  const sleepNeededHours = ss?.sleep_needed
    ? msTohours(
        (ss.sleep_needed.baseline_milli ?? 0) +
        (ss.sleep_needed.need_from_sleep_debt_milli ?? 0) +
        (ss.sleep_needed.need_from_recent_strain_milli ?? 0)
      )
    : null;

  // Strain — prefer workout, fall back to cycle
  const strainSource = ws ?? cs;
  const dayStrain = strainSource ? round(strainSource.strain, 1) : null;
  const strainPct = dayStrain != null ? Math.round((dayStrain / 21) * 100) : 0;
  const calories = strainSource?.kilojoule != null
    ? Math.round(strainSource.kilojoule / 4.184)
    : null;

  const hasWorkout = ws != null;
  const workoutSport = workoutRecord?.sport_id != null
    ? (SPORT_NAMES[workoutRecord.sport_id] ?? `Sport ${workoutRecord.sport_id}`)
    : null;
  const workoutDurationMin = (workoutRecord?.start && workoutRecord?.end)
    ? Math.round((new Date(workoutRecord.end) - new Date(workoutRecord.start)) / 60_000)
    : null;

  // Meta
  const userName = data.profile?.first_name ?? "Athlete";
  const now = new Date();
  const lastUpdated = now.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const dataDate = now.toLocaleDateString("en-US", { month: "short", day: "numeric" });

  const allDataAvailable = [rs, ss, ws ?? cs].every(Boolean);

  return {
    recovery_score: recoveryScore,
    recovery_level: recoveryLevel(recoveryScore),
    hrv,
    rhr,
    spo2,
    skin_temp_f: skinTempF,
    sleep_performance: sleepPerformance,
    sleep_efficiency: sleepEfficiency,
    sleep_consistency: sleepConsistency,
    sleep_duration_hours: sleepDurationHours,
    sleep_rem_hours: sleepRemHours,
    sleep_deep_hours: sleepDeepHours,
    sleep_cycles: sleepCycles,
    sleep_needed_hours: sleepNeededHours,
    day_strain: dayStrain,
    strain_level: strainLevel(dayStrain),
    strain_pct: strainPct,
    calories,
    has_workout: hasWorkout,
    workout_sport: workoutSport,
    workout_duration_min: workoutDurationMin,
    user_name: userName,
    last_updated: lastUpdated,
    data_date: dataDate,
    all_data_available: allDataAvailable,
  };
}
