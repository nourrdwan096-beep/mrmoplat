'use client';

import React from 'react';
import { TeacherLayout } from '@/components/teacher/TeacherLayout';
import TeacherSecurityRadarClient from '@/components/teacher/TeacherSecurityRadarClient';

export default function TeacherSecurityPage() {
  return React.createElement(
    TeacherLayout,
    null,
    React.createElement(TeacherSecurityRadarClient),
  );
}
