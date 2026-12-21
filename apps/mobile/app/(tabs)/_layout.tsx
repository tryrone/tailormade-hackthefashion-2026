import React from 'react';
import AppTabs from '../../src/AppTabs';
import { TaskNavigationProvider } from '../../src/TaskNavigation';
import { TabContentContext } from '../../src/TabContentContext';
import { GuidedTourProvider } from '../../src/GuidedTour';
import { Gate } from '../../src/Gate';
export default function Layout() {
  return (
    <Gate>
      <TaskNavigationProvider>
        <GuidedTourProvider>
          <TabContentContext.Provider value={true}>
            <AppTabs />
          </TabContentContext.Provider>
        </GuidedTourProvider>
      </TaskNavigationProvider>
    </Gate>
  );
}
