import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*'] // ignore build files
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
