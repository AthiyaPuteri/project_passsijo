import { getRegisterApi } from '../../services/registrationWriteSetup.js';

/**
 * The only door from the registration screen to the registration service (Batch 18b), like authActions.js for the sign-in screens. The screen
 * (RegisterPage) knows nothing of services; the route element in src/app passes this function as its `onSubmit`.
 *
 * It resolves with the new user when the server answered 201 and rejects with the AppError of the failed attempt. It navigates nowhere and
 * never signs anybody in: registering creates an account, not a session.
 *
 * @param {{ username: string, email: string, password: string, signal?: AbortSignal }} input
 */
export const submitRegistration = (input) => getRegisterApi().register(input);
