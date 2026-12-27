import React from 'react';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import i18n from '@/i18n';
import { NativeButton } from './NativeButton';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || null,
    };
  }

  override componentDidCatch(error: Error): void {
    console.error('[ErrorBoundary]', error.message);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
  };

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.title}>{i18n.t('common.error')}</Text>
          <Text style={styles.message}>{i18n.t('errors.unexpected')}</Text>
          {this.state.errorMessage ? (
            <Text style={styles.detail}>{this.state.errorMessage}</Text>
          ) : null}
          <NativeButton
            label={i18n.t('common.retry')}
            onPress={this.handleReset}
            variant="primary"
          />
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  title: {
    fontSize: theme.typography.size.xl,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  message: {
    fontSize: theme.typography.size.md,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  detail: {
    fontSize: theme.typography.size.xs,
    color: theme.colors.textMuted,
    textAlign: 'center',
  },
}));
