import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../AppText';
import { AppButton } from '../AppButton';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class GlobalErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (__DEV__) {
      console.error('[GlobalErrorBoundary] Fatal uncaught UI error:', error, errorInfo);
    }
  }

  componentDidMount() {
    // Install unhandled promise rejection handler in React Native if available
    if (typeof (global as any).HermesInternal !== 'undefined') {
      const originalHandler = (global as any).onunhandledrejection;
      (global as any).onunhandledrejection = (event: any) => {
        if (__DEV__) {
          console.warn('[UnhandledPromiseRejection]:', event?.reason);
        }
        if (originalHandler) {
          originalHandler(event);
        }
      };
    }
  }

  handleRestart = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.iconCircle}>
            <Ionicons name="warning-outline" size={44} color="#D97757" />
          </View>

          <AppText variant="title" weight="bold" style={styles.title}>
            Something went wrong
          </AppText>

          <AppText variant="body" color="secondary" style={styles.message}>
            An unexpected error occurred. Your conversations and local data are safe. Please restart the screen to continue.
          </AppText>

          <AppButton
            title="Reload App"
            onPress={this.handleRestart}
            variant="primary"
            size="md"
            style={{ minWidth: 160 }}
          />
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#101114',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  iconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: 'rgba(217, 119, 87, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(217, 119, 87, 0.25)',
  },
  title: {
    textAlign: 'center',
    marginBottom: 8,
    color: '#FFFFFF',
  },
  message: {
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 28,
    maxWidth: 320,
    color: '#9CA3AF',
  },
});
