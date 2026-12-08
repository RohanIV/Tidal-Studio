import type { UserSignupEvent } from '@netlify/functions'

export default {
  userSignup(event: UserSignupEvent) {
    const roles = event.user.appMetadata?.roles
    if (Array.isArray(roles) && roles.length > 0) {
      return { user: event.user }
    }

    return {
      user: {
        ...event.user,
        appMetadata: {
          ...event.user.appMetadata,
          roles: ['client'],
        },
      },
    }
  },
}
